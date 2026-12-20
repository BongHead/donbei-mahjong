import type { PlayerAction, LegalAction } from '@common/game/actions.js';
import type { PerSeat, Seat } from '@common/game/seat.js';
import type { Payment } from '@common/game/scoring.js';
import type { TileId } from '@common/tiles/tile.js';
import type { ExposedMeld } from './melds.js';
import type { WinEvaluation } from './scoring.js';
import { drawFront, type Wall } from './wall.js';

/** Tiles dealt to each player before the dealer's extra tile. */
export const HAND_SIZE = 13;

export interface PlayerRoundState {
    /** Concealed tiles, including the tile just drawn. */
    concealed: TileId[];
    /** The tile drawn this turn (normal or replacement draw), still in `concealed`. Null after a claim. */
    drawnTile: TileId | null;
    melds: ExposedMeld[];
    /** Discards still in front of the player (claimed discards are removed). */
    discards: TileId[];
    /** Has discarded or claimed at least once. Closes the first-turn special-set window (RULES.md §6). */
    hasActed: boolean;
    /** Declared ready (扣牌 / 报听): the hand is locked, so the player can only win or throw the tile they draw. */
    ting: boolean;
}

export type RoundPhase = 'turn' | 'claimWindow' | 'robKongWindow' | 'ended';

/**
 * The open claim window after a discard, or the rob-kong window after a bu gang.
 * `options[seat]` is empty for seats that can't claim; `responses[seat]` is null until the seat answers.
 */
export interface PendingClaims {
    tileId: TileId;
    fromSeat: Seat;
    options: PerSeat<LegalAction[]>;
    responses: PerSeat<PlayerAction | null>;
}

export interface RoundWin {
    winner: Seat;
    discarder: Seat | null;
    selfDraw: boolean;
    robKong: boolean;
    winningTileId: TileId;
    evaluation: WinEvaluation;
    payments: Payment[];
}

export interface RoundOutcome {
    kind: 'win' | 'draw';
    wins: RoundWin[];
}

/** One hand, from the deal to a win or an empty wall. Plain data: the engine never mutates a state it was given. */
export interface RoundState {
    handNumber: number;
    dealer: Seat;
    wall: Wall;
    players: PerSeat<PlayerRoundState>;
    phase: RoundPhase;
    /** Whose turn it is; during a claim or rob-kong window, the seat that discarded or added to its peng. */
    activeSeat: Seat;
    /** `draw`: the active player drew a tile (may hu, gang, …). `claim`: they just chi'd or peng'd and must discard. */
    turnKind: 'draw' | 'claim';
    claims: PendingClaims | null;
    outcome: RoundOutcome | null;
}

export function nextSeat(seat: Seat, steps = 1): Seat {
    return ((seat + steps) % 4) as Seat;
}

/** Seats after `from` in turn order: [next, opposite, previous]. */
export function seatsAfter(from: Seat): Seat[] {
    return [nextSeat(from, 1), nextSeat(from, 2), nextSeat(from, 3)];
}

/**
 * Deals a new hand: 13 tiles to each seat from the front of the wall, starting with the dealer,
 * then the dealer's 14th tile, which counts as the dealer's first draw.
 */
export function startRound(handNumber: number, dealer: Seat, wall: Wall): RoundState {
    let current = wall;
    const draw = (): TileId => {
        const result = drawFront(current);
        current = result.wall;
        return result.tileId;
    };
    const emptyPlayer = (): PlayerRoundState => ({ concealed: [], drawnTile: null, melds: [], discards: [], hasActed: false, ting: false });
    const players: PerSeat<PlayerRoundState> = [emptyPlayer(), emptyPlayer(), emptyPlayer(), emptyPlayer()];

    for (let offset = 0; offset < 4; offset++) {
        const player = players[nextSeat(dealer, offset)];
        for (let i = 0; i < HAND_SIZE; i++) player.concealed.push(draw());
    }
    const dealerTile = draw();
    players[dealer].concealed.push(dealerTile);
    players[dealer].drawnTile = dealerTile;

    return { handNumber, dealer, wall: current, players, phase: 'turn', activeSeat: dealer, turnKind: 'draw', claims: null, outcome: null };
}
