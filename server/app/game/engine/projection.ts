import type { GameEvent } from '@common/game/game-events.js';
import type { GamePhase, PlayerView, SeatView } from '@common/game/player-view.js';
import type { MatchSummary } from '@common/game/scoring.js';
import { SEATS, type PerSeat, type Seat } from '@common/game/seat.js';
import { legalActions } from './legal-actions.js';
import type { MatchState } from './match.js';
import { kindOf, toTile } from './tiles.js';
import { toMeldView } from './views.js';
import { wallRemaining } from './wall.js';

export interface SeatIdentity {
    userId: string;
    displayName: string;
    connected: boolean;
    isBot: boolean;
    /** Current points in the lobby. */
    points: number;
}

/** Session data that isn't part of the engine state. */
export interface ProjectionMeta {
    gameId: string;
    version: number;
    deadline: number | null;
    identities: PerSeat<SeatIdentity>;
    readyForNext: PerSeat<boolean>;
    matchSummary: MatchSummary | null;
}

/**
 * The only way game state leaves the server (ARCHITECTURE.md §5.4). The view for `seat` holds that seat's own tiles,
 * everything face up on the table, and counts for everything else. Never the wall order or another seat's tiles.
 */
export function projectView(match: MatchState, seat: Seat, meta: ProjectionMeta): PlayerView {
    const { round } = match;
    const handOver = match.phase !== 'playing';
    const me = round.players[seat];

    const seats = SEATS.map((other): SeatView => ({
        ...meta.identities[other],
        concealedCount: round.players[other].concealed.length,
        melds: round.players[other].melds.map((meld) => toMeldView(meld, other === seat || handOver)),
        discards: round.players[other].discards.map(toTile),
        score: match.scores[other],
        ting: round.players[other].ting,
    })) as PerSeat<SeatView>;

    const phase: GamePhase = match.phase === 'playing' ? (round.phase === 'ended' ? 'handOver' : round.phase) : match.phase;
    return {
        gameId: meta.gameId,
        version: meta.version,
        phase,
        handNumber: round.handNumber,
        handsPerMatch: match.handsPerMatch,
        dealerSeat: round.dealer,
        mySeat: seat,
        activeSeat: round.activeSeat,
        deadline: meta.deadline,
        wallRemaining: wallRemaining(round.wall),
        myHand: [...me.concealed].sort((a, b) => kindOf(a) - kindOf(b) || a - b).map(toTile),
        myDrawnTile: round.phase === 'turn' && round.activeSeat === seat ? me.drawnTile : null,
        seats,
        claimableTile: round.claims ? { seat: round.claims.fromSeat, tile: toTile(round.claims.tileId) } : null,
        legalActions: match.phase === 'playing' ? legalActions(round, seat, match.rules) : [],
        lastResult: handOver ? (match.history[match.history.length - 1] ?? null) : null,
        readyForNext: meta.readyForNext,
        history: match.history,
        matchSummary: meta.matchSummary,
        rules: match.rules,
    };
}

/** Events as `seat` may see them: another seat's an gang stays face down. */
export function projectEvents(events: readonly GameEvent[], seat: Seat): GameEvent[] {
    return events.map((event) => {
        if ((event.type === 'declared' || event.type === 'claimed') && event.seat !== seat && event.meld.type === 'anGang') {
            return { ...event, meld: { type: 'anGang', tiles: [], hidden: true } };
        }
        return event;
    });
}
