import type { PlayerAction } from '@common/game/actions.js';
import { SEATS, type PerSeat } from '@common/game/seat.js';
import type { LobbySettings } from '@common/lobby/lobby-settings.js';
import { GameSocketEvents } from '@common/socket-events/game-events.js';
import { MATCH_REPOSITORY, USER_REPOSITORY, type MatchRepository, type UserRepository } from '@app/persistence/repositories.js';
import { AppEvents } from '@app/realtime/app-events.js';
import { RealtimeService } from '@app/realtime/realtime.service.js';
import { Inject, Injectable, Logger, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Subscription } from 'rxjs';
import { ruleConfigFor } from '@app/lobby/lobby-settings.js';
import { cryptoRng, shuffle } from './engine/rng.js';
import { GAME_TIMING, WALL_FACTORY, type GameTiming, type WallFactory } from './game-config.js';
import { GameSession, type GamePlayer } from './game-session.js';

/** Finished games stay readable (final scores screen) for this long. */
const FINISHED_GAME_TTL_MS = 10 * 60 * 1000;

export interface CreateGameOptions {
    lobbyId: string;
    players: GamePlayer[];
    settings: LobbySettings;
}

/** All running games, and which game each user is playing (one at a time). */
@Injectable()
export class GameManager implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(GameManager.name);
    private readonly games = new Map<string, GameSession>();
    private readonly gameByUser = new Map<string, string>();
    private subscription: Subscription | null = null;

    constructor(
        private readonly realtime: RealtimeService,
        private readonly events: AppEvents,
        @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
        @Inject(USER_REPOSITORY) private readonly users: UserRepository,
        @Inject(GAME_TIMING) private readonly timing: GameTiming,
        @Inject(WALL_FACTORY) private readonly newWall: WallFactory,
    ) {}

    onModuleInit(): void {
        this.subscription = this.events.events$.subscribe((event) => {
            // Coming back online is not enough to take over from the bot: that happens when the table page loads (`resync`).
            if (event.type === 'userDisconnected') this.sessionForUser(event.userId)?.setAway(event.userId, true);
        });
    }

    onModuleDestroy(): void {
        this.subscription?.unsubscribe();
        for (const session of this.games.values()) session.dispose();
    }

    /** Starts a game. Seats are shuffled, so the first dealer (East) is random. */
    createGame(options: CreateGameOptions): GameSession {
        const players = shuffle(options.players, cryptoRng) as PerSeat<GamePlayer>;
        const session = new GameSession({
            id: randomUUID(),
            lobbyId: options.lobbyId,
            players,
            rules: ruleConfigFor(options.settings),
            settings: options.settings,
            timing: this.timing,
            newWall: this.newWall,
            send: (userId, message) => this.realtime.emitToUser(userId, GameSocketEvents.View, message),
            onFinished: (finished) => void this.onFinished(finished),
            onBotError: (error) => this.logger.error(`Bot error: ${error instanceof Error ? error.stack : String(error)}`),
        });
        this.games.set(session.id, session);
        for (const player of players) {
            if (player.isBot) continue;
            this.gameByUser.set(player.userId, session.id);
            if (!this.realtime.isOnline(player.userId)) session.setAway(player.userId, true);
            this.events.emit({ type: 'statusChanged', userId: player.userId });
        }
        this.logger.log(`Game ${session.id} started`);
        return session;
    }

    /** The game the user is currently playing, if any. */
    gameIdFor(userId: string): string | null {
        return this.gameByUser.get(userId) ?? null;
    }

    act(userId: string, gameId: string, version: number, action: PlayerAction): void {
        this.require(gameId).act(userId, version, action);
    }

    readyNext(userId: string, gameId: string): void {
        this.require(gameId).readyNext(userId);
    }

    resync(userId: string, gameId: string): void {
        this.require(gameId).resync(userId);
    }

    /** The player closed the table page. A bot plays for them until they come back. */
    away(userId: string, gameId: string): void {
        this.require(gameId).setAway(userId, true);
    }

    /** The player gives up their seat in the game they're playing. A bot finishes it for them. */
    leave(userId: string): void {
        this.sessionForUser(userId)?.leave(userId);
        this.gameByUser.delete(userId);
    }

    /** Stops a game before its end, without saving it. */
    close(gameId: string): void {
        this.games.get(gameId)?.close();
    }

    /** Whether the user has a seat in this running game. */
    hasSeat(userId: string, gameId: string): boolean {
        const session = this.games.get(gameId);
        return !!session && !session.isFinished && session.seatOf(userId) !== null;
    }

    rejoin(userId: string, gameId: string): void {
        this.require(gameId).rejoin(userId);
        this.gameByUser.set(userId, gameId);
    }

    private sessionForUser(userId: string): GameSession | undefined {
        const gameId = this.gameByUser.get(userId);
        return gameId ? this.games.get(gameId) : undefined;
    }

    private require(gameId: string): GameSession {
        const session = this.games.get(gameId);
        if (!session) throw new NotFoundException('That game is over or does not exist');
        return session;
    }

    private async onFinished(session: GameSession): Promise<void> {
        for (const player of session.players) {
            if (this.gameByUser.get(player.userId) === session.id) this.gameByUser.delete(player.userId);
        }
        setTimeout(() => this.games.delete(session.id), FINISHED_GAME_TTL_MS).unref?.();

        if (session.completed) {
            try {
                await this.saveMatch(session);
            } catch (error) {
                this.logger.error(`Could not save game ${session.id}: ${String(error)}`);
            }
        } else {
            this.logger.log(`Game ${session.id} abandoned`);
        }
        const points = Object.fromEntries(SEATS.map((seat) => [session.players[seat].userId, session.pointsOf(seat)]));
        this.events.emit({ type: 'gameEnded', gameId: session.id, lobbyId: session.lobbyId, points });
        for (const player of session.players) if (!player.isBot) this.events.emit({ type: 'statusChanged', userId: player.userId });
    }

    private async saveMatch(session: GameSession): Promise<void> {
        const { scores, history } = session.state;
        const view = session.viewFor(0);
        const summary = view.matchSummary;
        if (!summary) return;
        await this.matches.save({
            id: session.id,
            endedAt: summary.endedAt,
            // Points only exist in the lobby, so history keeps just the match score.
            players: summary.players.map(({ userId, displayName, seat, score, rank }) => ({ userId, displayName, seat, score, rank })),
            hands: history,
        });
        for (const player of summary.players) {
            const user = await this.users.findById(player.userId);
            if (!user) continue;
            const handsWon = history.filter((hand) => hand.wins.some((win) => win.winner === player.seat)).length;
            await this.users.update(user.id, {
                stats: {
                    matchesPlayed: user.stats.matchesPlayed + 1,
                    // A first place only counts as a win with a positive score (not when everyone ties at 0).
                    matchesWon: user.stats.matchesWon + (player.rank === 1 && player.score > 0 ? 1 : 0),
                    handsWon: user.stats.handsWon + handsWon,
                    totalPoints: user.stats.totalPoints + scores[player.seat],
                },
            });
        }
    }
}
