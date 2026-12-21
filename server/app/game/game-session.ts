import type { PlayerAction } from '@common/game/actions.js';
import type { GameEvent } from '@common/game/game-events.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import type { MatchSummary } from '@common/game/scoring.js';
import { SEATS, type PerSeat, type Seat } from '@common/game/seat.js';
import type { LobbySettings } from '@common/lobby/lobby-settings.js';
import type { GameViewMessage } from '@common/socket-events/payloads.js';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { legalActions } from './engine/legal-actions.js';
import { isClaimWindowDecided, pendingSeats, timeoutAction } from './engine/round.js';
import { matchApply, matchSettle, pointsOf, startMatch, startNextHand, type MatchState, type MatchStep } from './engine/match.js';
import { chooseAction } from './bot/bot-player.js';
import { projectEvents, projectView, type SeatIdentity } from './engine/projection.js';
import type { GameTiming, WallFactory } from './game-config.js';

export interface GamePlayer {
    userId: string;
    displayName: string;
    /** Points the player brings into the match. */
    points: number;
    isBot: boolean;
}

export interface GameSessionOptions {
    id: string;
    lobbyId: string;
    players: PerSeat<GamePlayer>;
    rules: RuleConfig;
    settings: LobbySettings;
    timing: GameTiming;
    newWall: WallFactory;
    send: (userId: string, message: GameViewMessage) => void;
    onFinished: (session: GameSession) => void;
    /** A bot failed to choose a move (a bug): the session played a safe default instead. */
    onBotError?: (error: unknown) => void;
    now?: () => number;
}

/**
 * One running game: owns the engine state, the timers and the broadcasting (ARCHITECTURE.md §5.5).
 * Every change sends a fresh PlayerView to each seat. Bots play their own seats, and the seats of players who are away.
 */
export class GameSession {
    readonly id: string;
    readonly lobbyId: string;
    readonly players: PerSeat<GamePlayer>;
    private match: MatchState;
    private version = 0;
    private deadline: number | null = null;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private abandonTimer: ReturnType<typeof setTimeout> | null = null;
    private windowKey: string | null = null;
    private windowOpenedAt = 0;
    private turnKey: string | null = null;
    private turnStartedAt = 0;
    /** Players who are away: disconnected, not on the table page, or gone for good (`left`). */
    private readonly away: PerSeat<boolean> = [false, false, false, false];
    private readonly awaySince: PerSeat<number> = [0, 0, 0, 0];
    private readonly left: PerSeat<boolean> = [false, false, false, false];
    private handOverKey: number | null = null;
    private handOverSince = 0;
    private readyForNext: PerSeat<boolean> = [false, false, false, false];
    private summary: MatchSummary | null = null;
    private finished = false;
    private readonly now: () => number;

    constructor(private readonly options: GameSessionOptions) {
        this.id = options.id;
        this.lobbyId = options.lobbyId;
        this.players = options.players;
        this.now = options.now ?? Date.now;
        const rules = { ...options.rules, handsPerMatch: options.settings.handsPerMatch };
        const started = startMatch(rules, options.newWall(), 0, options.players.map((player) => player.points) as PerSeat<number>);
        this.match = started.match;
        this.afterChange(started.events);
    }

    get isFinished(): boolean {
        return this.finished;
    }

    /** True when the match was played to the end (not abandoned). */
    get completed(): boolean {
        return this.match.phase === 'matchOver';
    }

    get state(): MatchState {
        return this.match;
    }

    /** What a seat has right now: the points it brought plus what it won or lost (RULES.md §8.1). */
    pointsOf(seat: Seat): number {
        return pointsOf(this.match, seat);
    }

    seatOf(userId: string): Seat | null {
        const seat = this.players.findIndex((player) => player.userId === userId);
        return seat === -1 ? null : (seat as Seat);
    }

    /** A player's action. `version` must match the view they acted on. */
    act(userId: string, version: number, action: PlayerAction): void {
        const seat = this.requireSeat(userId);
        if (version !== this.version) throw new ConflictException('The game moved on; your view was out of date');
        this.apply(seat, action);
    }

    /** "Next hand" on the hand-over screen. The hand is dealt once every connected player is ready. */
    readyNext(userId: string): void {
        const seat = this.requireSeat(userId);
        if (this.match.phase !== 'handOver') return;
        this.readyForNext[seat] = true;
        if (this.everyoneReady()) this.dealNextHand();
        else this.broadcast([]);
    }

    /** The player is at the table (first load, reconnect or page reload): they take over from the bot and get the view. */
    resync(userId: string): void {
        const seat = this.requireSeat(userId);
        this.setAway(userId, false);
        this.options.send(userId, { view: this.viewFor(seat), events: [] });
    }

    /** While a player is away, a bot plays for them. */
    setAway(userId: string, away: boolean): void {
        const seat = this.seatOf(userId);
        if (seat === null || this.finished || this.left[seat] || this.away[seat] === away) return;
        this.away[seat] = away;
        this.awaySince[seat] = this.now();
        this.awayChanged();
    }

    /** The player gives up their seat. A bot plays on for them right away, unless they `rejoin`. */
    leave(userId: string): void {
        const seat = this.seatOf(userId);
        if (seat === null || this.finished) return;
        this.left[seat] = true;
        this.away[seat] = true;
        this.awaySince[seat] = Number.NEGATIVE_INFINITY;
        this.awayChanged();
    }

    /** A player who left wants their seat back. They take over once their table page loads (`resync`). */
    rejoin(userId: string): void {
        const seat = this.seatOf(userId);
        if (seat !== null) this.left[seat] = false;
    }

    /** Ends the game early. Does nothing if it is already over. */
    close(): void {
        this.finish();
    }

    /** Stops all timers. */
    dispose(): void {
        if (this.timer) clearTimeout(this.timer);
        if (this.abandonTimer) clearTimeout(this.abandonTimer);
        this.timer = null;
        this.abandonTimer = null;
    }

    viewFor(seat: Seat, match = this.match) {
        return projectView(match, seat, {
            gameId: this.id,
            version: this.version,
            deadline: this.deadline,
            identities: this.players.map((player, index): SeatIdentity => ({
                userId: player.userId,
                displayName: player.displayName,
                connected: !this.away[index],
                isBot: player.isBot,
                points: this.pointsOf(index as Seat),
            })) as PerSeat<SeatIdentity>,
            readyForNext: this.readyForNext,
            matchSummary: this.summary,
        });
    }

    private awayChanged(): void {
        const nobodyHere = SEATS.every((seat) => this.isAutomatic(seat));
        if (!nobodyHere && this.abandonTimer) {
            clearTimeout(this.abandonTimer);
            this.abandonTimer = null;
        } else if (nobodyHere && !this.abandonTimer) {
            this.abandonTimer = setTimeout(() => this.finish(), this.options.timing.abandonMs);
        }
        if (this.match.phase === 'handOver' && !nobodyHere && this.everyoneReady()) this.dealNextHand();
        else this.afterChange([]);
    }

    /** A bot decides for this seat: it's a bot's own seat, or its player is away. */
    private isAutomatic(seat: Seat): boolean {
        return this.players[seat].isBot || this.away[seat];
    }

    /** When the bot in this seat acts on something that came up at `since`. Away players get a moment to come back first. */
    private automaticAt(seat: Seat, since: number, delayMs: number): number {
        const thinking = since + delayMs;
        return this.players[seat].isBot ? thinking : Math.max(thinking, this.awaySince[seat] + this.options.timing.disconnectedMs);
    }

    private everyoneReady(): boolean {
        return SEATS.every((seat) => this.readyForNext[seat] || this.isAutomatic(seat));
    }

    private apply(seat: Seat, action: PlayerAction): void {
        if (this.match.phase !== 'playing') throw new ConflictException('The hand is over');
        this.commit(matchApply(this.match, seat, action));
    }

    private settle(force: boolean): void {
        this.commit(matchSettle(this.match, force));
    }

    private commit(step: MatchStep): void {
        this.match = step.match;
        this.afterChange(step.events);
    }

    private dealNextHand(): void {
        if (this.match.phase !== 'handOver') return;
        this.readyForNext = [false, false, false, false];
        this.commit(startNextHand(this.match, this.options.newWall()));
    }

    /** Bumps the version, reschedules the timer for whatever happens next, and sends everyone their view. */
    private afterChange(events: GameEvent[]): void {
        this.version++;
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.deadline = null;
        const { round } = this.match;
        const timing = this.options.timing;
        const now = this.now();

        if (this.match.phase === 'matchOver') {
            this.finish();
            this.broadcast(events);
            return;
        }
        if (this.match.phase === 'handOver') {
            if (this.handOverKey !== round.handNumber) {
                this.handOverKey = round.handNumber;
                this.handOverSince = now;
            }
            const next = this.handOverSince + timing.handOverMs;
            this.schedule(next, next, () => this.dealNextHand());
            this.broadcast(events);
            return;
        }

        const { discardSeconds, claimSeconds } = this.options.settings;
        if (round.phase === 'turn') {
            this.windowKey = null;
            const seat = round.activeSeat;
            const key = `${round.handNumber}:${seat}:${round.wall.front}:${round.wall.back}:${round.players[seat].melds.length}`;
            if (key !== this.turnKey) {
                this.turnKey = key;
                this.turnStartedAt = now;
            }
            // discardSeconds null = no time limit.
            const shownDeadline = discardSeconds === null ? null : this.turnStartedAt + discardSeconds * 1000;
            if (this.isAutomatic(seat)) {
                const botAt = this.automaticAt(seat, this.turnStartedAt, timing.botTurnMs);
                this.schedule(shownDeadline, shownDeadline === null ? botAt : Math.min(botAt, shownDeadline), () => this.playForSeat(seat));
            } else if (this.onlyThrowsDrawnTile(seat)) {
                // After kou pai the hand is locked: unless it wins, the drawn tile goes out on its own, a moment after the draw.
                const autoAt = this.turnStartedAt + timing.autoDiscardMs;
                const at = shownDeadline === null ? autoAt : Math.min(autoAt, shownDeadline);
                this.schedule(at, at, () => this.timeout(seat));
            } else {
                this.schedule(shownDeadline, shownDeadline === null ? null : shownDeadline + timing.graceMs, () => this.timeout(seat));
            }
        } else if (round.claims) {
            const key = `${round.phase}:${round.claims.fromSeat}:${round.claims.tileId}`;
            if (key !== this.windowKey) {
                this.windowKey = key;
                this.windowOpenedAt = now;
            }
            const earliest = this.windowOpenedAt + timing.minClaimWindowMs;
            const shownDeadline = claimSeconds === null ? null : this.windowOpenedAt + claimSeconds * 1000;
            if (isClaimWindowDecided(round, this.match.rules)) {
                if (now >= earliest) {
                    // Resolve right away, keeping this step's events for the broadcast.
                    const step = matchSettle(this.match, false);
                    this.match = step.match;
                    this.afterChange([...events, ...step.events]);
                    return;
                }
                this.schedule(shownDeadline, earliest, () => this.settle(false));
            } else {
                const forceAt = shownDeadline === null ? null : shownDeadline + timing.graceMs;
                const automatic = pendingSeats(round).filter((seat) => this.isAutomatic(seat));
                const answerAt = (seat: Seat) => this.automaticAt(seat, this.windowOpenedAt, timing.botClaimMs);
                const nextAnswer = Math.min(...automatic.map(answerAt));
                if (automatic.length > 0 && (forceAt === null || nextAnswer < forceAt)) {
                    // Bots answer on their own; players at the table keep their full time.
                    const due = automatic.filter((seat) => answerAt(seat) <= nextAnswer);
                    this.schedule(shownDeadline, nextAnswer, () => this.answerForSeats(due));
                } else {
                    this.schedule(shownDeadline, forceAt, () => this.settle(true));
                }
            }
        }
        this.broadcast(events);
    }

    /** The seat's hand is locked (kou pai) and it can't win now: its only move is throwing the tile it drew. */
    private onlyThrowsDrawnTile(seat: Seat): boolean {
        if (!this.match.round.players[seat].ting) return false;
        const legal = legalActions(this.match.round, seat, this.match.rules);
        return legal.length === 1 && legal[0].type === 'discard';
    }

    private timeout(seat: Seat): void {
        if (this.match.phase !== 'playing' || this.match.round.phase !== 'turn' || this.match.round.activeSeat !== seat) return;
        this.apply(seat, timeoutAction(this.match.round, seat));
    }

    /** Shows `shownDeadline` to players (null: no countdown) and runs `callback` at `fireAt` (null: never). */
    private schedule(shownDeadline: number | null, fireAt: number | null, callback: () => void): void {
        this.deadline = shownDeadline;
        if (fireAt !== null) this.timer = setTimeout(callback, Math.max(0, fireAt - this.now()));
    }

    private playForSeat(seat: Seat): void {
        if (this.match.phase !== 'playing' || this.match.round.phase !== 'turn' || this.match.round.activeSeat !== seat) return;
        this.commit(this.botStep(this.match, seat));
    }

    /** One bot move. The bot only gets the view a person in that seat would get, so it can't cheat. */
    private botStep(match: MatchState, seat: Seat): MatchStep {
        try {
            const action = chooseAction(this.viewFor(seat, match));
            if (action) return matchApply(match, seat, action);
        } catch (error) {
            this.options.onBotError?.(error);
        }
        // Never let a bot problem stop the game.
        return matchApply(match, seat, match.round.phase === 'turn' ? timeoutAction(match.round, seat) : { type: 'pass' });
    }

    /** Answers a claim window for the bots, and for players who are away. */
    private answerForSeats(seats: Seat[]): void {
        let match = this.match;
        const events: GameEvent[] = [];
        for (const seat of seats) {
            if (match.phase !== 'playing' || !pendingSeats(match.round).includes(seat)) continue;
            const step = this.botStep(match, seat);
            match = step.match;
            events.push(...step.events);
        }
        this.commit({ match, events });
    }

    private broadcast(events: GameEvent[]): void {
        for (const seat of SEATS) {
            if (this.players[seat].isBot) continue;
            this.options.send(this.players[seat].userId, { view: this.viewFor(seat), events: projectEvents(events, seat) });
        }
    }

    private finish(): void {
        if (this.finished) return;
        this.finished = true;
        this.dispose();
        this.summary = this.buildSummary();
        this.options.onFinished(this);
    }

    private buildSummary(): MatchSummary {
        const ranked = SEATS.map((seat) => ({ seat, score: this.match.scores[seat] })).sort((a, b) => b.score - a.score);
        return {
            gameId: this.id,
            endedAt: new Date(this.now()).toISOString(),
            handsPlayed: this.match.history.length,
            players: ranked.map(({ seat, score }) => ({
                seat,
                userId: this.players[seat].userId,
                displayName: this.players[seat].displayName,
                score,
                points: this.pointsOf(seat),
                rank: 1 + ranked.filter((other) => other.score > score).length,
            })),
        };
    }

    private requireSeat(userId: string): Seat {
        const seat = this.seatOf(userId);
        if (seat === null) throw new ForbiddenException('You are not playing in this game');
        if (this.left[seat] && !this.finished) throw new ForbiddenException('You left this game. Rejoin it from the lobby list');
        return seat;
    }
}
