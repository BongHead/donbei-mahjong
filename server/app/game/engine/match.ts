import type { PlayerAction } from '@common/game/actions.js';
import type { GameEvent } from '@common/game/game-events.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import type { HandResult, Payment, WinRecord } from '@common/game/scoring.js';
import { SEATS, type PerSeat, type Seat } from '@common/game/seat.js';
import { nextSeat, startRound, type RoundOutcome, type RoundState } from './round-state.js';
import { applyAction, settleClaims, type RoundStep } from './round.js';
import { toTile } from './tiles.js';
import { revealHand } from './views.js';
import type { Wall } from './wall.js';

export type MatchPhase = 'playing' | 'handOver' | 'matchOver';

/** A whole match: a fixed number of hands, or until a player runs out of points (RULES.md §8). */
export interface MatchState {
    rules: RuleConfig;
    handsPerMatch: number;
    /** Points each seat brought into the match. Nobody can lose more than they have. */
    stakes: PerSeat<number>;
    /** Net points won or lost in this match. */
    scores: PerSeat<number>;
    history: HandResult[];
    round: RoundState;
    phase: MatchPhase;
}

export interface MatchStep {
    match: MatchState;
    events: GameEvent[];
}

const UNLIMITED_STAKES: PerSeat<number> = [Infinity, Infinity, Infinity, Infinity];

export function startMatch(rules: RuleConfig, wall: Wall, firstDealer: Seat = 0, stakes = UNLIMITED_STAKES): MatchStep {
    const round = startRound(1, firstDealer, wall);
    const match: MatchState = {
        rules,
        handsPerMatch: rules.handsPerMatch,
        stakes,
        scores: [0, 0, 0, 0],
        history: [],
        round,
        phase: 'playing',
    };
    return { match, events: [{ type: 'handStarted', handNumber: 1, dealer: firstDealer }] };
}

/** Applies a player's action. When it ends the hand, the result is scored and the match moves to `handOver`. */
export function matchApply(match: MatchState, seat: Seat, action: PlayerAction): MatchStep {
    if (match.phase !== 'playing') throw new Error('The hand is over');
    return concludeIfEnded(match, applyAction(match.round, seat, action, match.rules));
}

/** Resolves an open claim window (see `settleClaims`). */
export function matchSettle(match: MatchState, force = false): MatchStep {
    if (match.phase !== 'playing') return { match, events: [] };
    return concludeIfEnded(match, settleClaims(match.round, match.rules, force));
}

/** Deals the next hand. Only valid in `handOver`. */
export function startNextHand(match: MatchState, wall: Wall): MatchStep {
    if (match.phase !== 'handOver') throw new Error('The current hand is not over');
    const dealer = nextDealer(match.round.dealer, match.round.outcome as RoundOutcome, match.rules);
    const handNumber = match.round.handNumber + 1;
    const round = startRound(handNumber, dealer, wall);
    return {
        match: { ...match, round, phase: 'playing' },
        events: [{ type: 'handStarted', handNumber, dealer }],
    };
}

/**
 * Who deals the next hand (RULES.md §8). After a draw the dealer keeps the deal (if `dealerKeepsOnDraw`) or passes it on.
 * After a win: with `rotate`, the dealer keeps the deal if they won, otherwise it passes to the next seat; with `winner`,
 * the winner deals. If several players won on one discard, the dealer keeps the deal if they are one of them, otherwise
 * the winner closest in turn order deals.
 */
export function nextDealer(dealer: Seat, outcome: RoundOutcome, rules: RuleConfig): Seat {
    if (outcome.kind === 'draw') return rules.dealerKeepsOnDraw ? dealer : nextSeat(dealer);
    if (outcome.wins.some((win) => win.winner === dealer)) return dealer;
    return rules.dealerAfterWin === 'winner' ? outcome.wins[0].winner : nextSeat(dealer);
}

/** What a seat has right now: the points it brought in plus what it won or lost. */
export function pointsOf(match: MatchState, seat: Seat): number {
    return match.stakes[seat] + match.scores[seat];
}

/**
 * Turns a finished round into the shared HandResult. `available` is what each seat had before the hand was settled:
 * a seat that owes more pays everything it has, to the first winner first (RULES.md §8.1).
 */
export function toHandResult(round: RoundState, available: PerSeat<number> = UNLIMITED_STAKES): HandResult {
    const left = [...available];
    const pay = (payment: Payment): Payment => {
        const points = Math.min(payment.points, left[payment.from]);
        left[payment.from] -= points;
        return points === payment.points ? payment : { ...payment, points, owed: payment.points };
    };
    const outcome = round.outcome as RoundOutcome;
    const scoreChanges: PerSeat<number> = [0, 0, 0, 0];
    const wins = outcome.wins.map((win): WinRecord => {
        const payments = win.payments.map(pay);
        for (const payment of payments) {
            scoreChanges[payment.to] += payment.points;
            scoreChanges[payment.from] -= payment.points;
        }
        return {
            winner: win.winner,
            discarder: win.discarder,
            selfDraw: win.selfDraw,
            robKong: win.robKong,
            winningTile: toTile(win.winningTileId),
            fan: win.evaluation.fan,
            totalFan: win.evaluation.totalFan,
            payments,
        };
    });
    return {
        handNumber: round.handNumber,
        dealer: round.dealer,
        outcome: outcome.kind,
        wins,
        scoreChanges,
        revealedHands: SEATS.map((seat) => revealHand(round.players[seat])) as PerSeat<ReturnType<typeof revealHand>>,
    };
}

function concludeIfEnded(match: MatchState, step: RoundStep): MatchStep {
    const next: MatchState = { ...match, round: step.round };
    const events = [...step.events];
    if (step.round.phase !== 'ended') return { match: next, events };

    const result = toHandResult(step.round, SEATS.map((seat) => pointsOf(match, seat)) as PerSeat<number>);
    next.history = [...match.history, result];
    next.scores = match.scores.map((score, seat) => score + result.scoreChanges[seat]) as PerSeat<number>;
    const someoneIsOut = SEATS.some((seat) => pointsOf(next, seat) <= 0);
    next.phase = someoneIsOut || step.round.handNumber >= match.handsPerMatch ? 'matchOver' : 'handOver';
    events.push(result.outcome === 'win' ? { type: 'won', result } : { type: 'drawGame', result });
    if (next.phase === 'matchOver') events.push({ type: 'matchEnded', finalScores: next.scores });
    return { match: next, events };
}
