import type { PlayerAction } from '@common/game/actions.js';
import type { GameEvent } from '@common/game/game-events.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import type { MatchSummary } from '@common/game/scoring.js';
import { SEATS, type PerSeat, type Seat } from '@common/game/seat.js';
import type { LobbySettings } from '@common/lobby/lobby-settings.js';
import type { GameViewMessage } from '@common/socket-events/payloads.js';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { isClaimWindowDecided, pendingSeats, timeoutAction } from './engine/round.js';
import { matchApply, matchSettle, pointsOf, startMatch, startNextHand, type MatchState, type MatchStep } from './engine/match.js';
import { projectEvents, projectView, type SeatIdentity } from './engine/projection.js';
import type { GameTiming, WallFactory } from './game-config.js';

export interface GamePlayer {
    userId: string;
    displayName: string;
    /** Points the player brings into the match. */
    points: number;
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
    now?: () => number;
}

/**
 * One running game: owns the engine state, the timers and the broadcasting (ARCHITECTURE.md §5.5).
 * Every change sends a fresh PlayerView to each seat.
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
    private readonly connected: PerSeat<boolean> = [true, true, true, true];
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
        if (SEATS.every((other) => this.readyForNext[other] || !this.connected[other])) this.dealNextHand();
        else this.broadcast([]);
    }

    /** Sends the current view to one player (after a reconnect or a page reload). */
    resync(userId: string): void {
        const seat = this.requireSeat(userId);
        this.options.send(userId, { view: this.viewFor(seat), events: [] });
    }

    setConnected(userId: string, connected: boolean): void {
        const seat = this.seatOf(userId);
        if (seat === null || this.connected[seat] === connected) return;
        this.connected[seat] = connected;
        if (this.abandonTimer) clearTimeout(this.abandonTimer);
        this.abandonTimer = null;
        if (!this.finished && this.connected.every((isConnected) => !isConnected)) {
            this.abandonTimer = setTimeout(() => this.finish(), this.options.timing.abandonMs);
        }
        if (!this.finished) this.afterChange([]);
    }

    /** Stops all timers. */
    dispose(): void {
        if (this.timer) clearTimeout(this.timer);
        if (this.abandonTimer) clearTimeout(this.abandonTimer);
        this.timer = null;
        this.abandonTimer = null;
    }

    viewFor(seat: Seat) {
        return projectView(this.match, seat, {
            gameId: this.id,
            version: this.version,
            deadline: this.deadline,
            identities: this.players.map((player, index): SeatIdentity => ({
                userId: player.userId,
                displayName: player.displayName,
                connected: this.connected[index],
                points: this.pointsOf(index as Seat),
            })) as PerSeat<SeatIdentity>,
            readyForNext: this.readyForNext,
            matchSummary: this.summary,
        });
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
            this.schedule(now + timing.handOverMs, now + timing.handOverMs, () => this.dealNextHand());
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
            // discardSeconds null = no time limit. A disconnected player still plays automatically, so nobody is stuck waiting.
            const shownDeadline = discardSeconds === null ? null : this.turnStartedAt + discardSeconds * 1000;
            let fire: number | null;
            if (this.connected[seat]) fire = shownDeadline === null ? null : shownDeadline + timing.graceMs;
            else fire = shownDeadline === null ? now + timing.disconnectedMs : Math.min(shownDeadline, now + timing.disconnectedMs);
            this.schedule(shownDeadline, fire, () => this.timeout(seat));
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
                const away = pendingSeats(round).filter((seat) => !this.connected[seat]);
                const awayPassAt = Math.max(earliest, this.windowOpenedAt + timing.disconnectedMs);
                const forceAt = shownDeadline === null ? null : shownDeadline + timing.graceMs;
                if (away.length > 0 && (forceAt === null || awayPassAt < forceAt)) {
                    // Disconnected players pass on their own; connected players keep their full time.
                    this.schedule(shownDeadline, awayPassAt, () => this.passFor(away));
                } else {
                    this.schedule(shownDeadline, forceAt, () => this.settle(true));
                }
            }
        }
        this.broadcast(events);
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

    /** Passes on behalf of disconnected players who are still holding up a claim window. */
    private passFor(seats: Seat[]): void {
        let match = this.match;
        const events: GameEvent[] = [];
        for (const seat of seats) {
            if (match.phase !== 'playing' || !pendingSeats(match.round).includes(seat)) continue;
            const step = matchApply(match, seat, { type: 'pass' });
            match = step.match;
            events.push(...step.events);
        }
        this.commit({ match, events });
    }

    private broadcast(events: GameEvent[]): void {
        for (const seat of SEATS) {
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
        return seat;
    }
}
