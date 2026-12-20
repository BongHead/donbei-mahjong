import type { Tile, TileId } from '../tiles/tile.js';
import type { LegalAction } from './actions.js';
import type { MeldView } from './meld.js';
import type { RuleConfig } from './rule-config.js';
import type { HandResult, MatchSummary } from './scoring.js';
import type { PerSeat, Seat } from './seat.js';

export type GamePhase = 'turn' | 'claimWindow' | 'robKongWindow' | 'handOver' | 'matchOver';

/** What a player can see about any seat, including their own. */
export interface SeatView {
    userId: string;
    displayName: string;
    /** False while the player is away (disconnected, or left the table). A bot plays for them. */
    connected: boolean;
    /** A computer player added in the lobby. */
    isBot: boolean;
    concealedCount: number;
    melds: MeldView[];
    discards: Tile[];
    /** Net points won or lost in this match. */
    score: number;
    /** The player's current points in the lobby: what they brought into the match plus `score`. */
    points: number;
    /** Declared ready (报听). Only used with the `requireTing` rule. */
    ting: boolean;
}

/** One player's view of the game. The server builds it, and it never contains hidden information. */
export interface PlayerView {
    gameId: string;
    /** Goes up on every state change. Clients ignore older views and send it back with each action. */
    version: number;
    phase: GamePhase;
    handNumber: number;
    handsPerMatch: number;
    dealerSeat: Seat;
    mySeat: Seat;
    /** Whose turn it is, or who discarded (claim window) or is adding to a peng (rob-kong window). */
    activeSeat: Seat;
    /** Epoch ms when the current timer runs out. */
    deadline: number | null;
    wallRemaining: number;
    myHand: Tile[];
    myDrawnTile: TileId | null;
    seats: PerSeat<SeatView>;
    /** The discard that can be claimed right now (claim window), or the tile being added to a peng (rob-kong window). */
    claimableTile: { seat: Seat; tile: Tile } | null;
    legalActions: LegalAction[];
    /** Set while the hand-over screen is showing. */
    lastResult: HandResult | null;
    /** Players who clicked "next hand" on the hand-over screen. */
    readyForNext: PerSeat<boolean>;
    history: HandResult[];
    /** Set once the match is over. */
    matchSummary: MatchSummary | null;
    rules: RuleConfig;
}
