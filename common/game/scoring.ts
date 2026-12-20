import type { Tile } from '../tiles/tile.js';
import type { MeldView } from './meld.js';
import type { PerSeat, Seat } from './seat.js';

/** One line of the fan breakdown on the score screen. */
export interface FanItem {
    /** Rule id, e.g. `pengPengHu`. */
    id: string;
    label: string;
    fan: number;
    /** How many times the rule applied, e.g. 2 for two gangs. */
    count?: number;
}

export interface Payment {
    from: Seat;
    to: Seat;
    /** Total fan for this payment, including the dealer bonus. */
    fan: number;
    /** What was actually paid. */
    points: number;
    /** The full amount, set only when the payer couldn't afford it and paid everything they had left. */
    owed?: number;
    /** True when the dealer's +1 fan applies to this payment (the dealer won or is paying). */
    dealerBonus: boolean;
}

export interface WinRecord {
    winner: Seat;
    /** Who discarded the winning tile (or made the robbed kong). Null for a self-draw. */
    discarder: Seat | null;
    selfDraw: boolean;
    robKong: boolean;
    winningTile: Tile;
    fan: FanItem[];
    /** Fan of the hand, without the dealer bonus. */
    totalFan: number;
    payments: Payment[];
}

export interface RevealedHand {
    concealed: Tile[];
    melds: MeldView[];
}

export interface HandResult {
    handNumber: number;
    dealer: Seat;
    outcome: 'win' | 'draw';
    /** Usually one; several when the `multipleWinners: 'all'` rule lets more than one player hu the same discard. */
    wins: WinRecord[];
    /** Points won (+) or lost (-) by each seat this hand. */
    scoreChanges: PerSeat<number>;
    /** Every seat's tiles, revealed when the hand ends. */
    revealedHands: PerSeat<RevealedHand>;
}

export interface MatchPlayerSummary {
    seat: Seat;
    userId: string;
    displayName: string;
    /** Net points won or lost in this match. */
    score: number;
    rank: number;
}

/** A player on the match-over screen. `points` isn't kept in the match history: points only exist in the lobby. */
export interface MatchStanding extends MatchPlayerSummary {
    /** Points left in the lobby after the match. */
    points: number;
}

export interface MatchSummary {
    gameId: string;
    endedAt: string;
    handsPlayed: number;
    players: MatchStanding[];
}
