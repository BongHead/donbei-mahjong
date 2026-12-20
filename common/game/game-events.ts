import type { Tile } from '../tiles/tile.js';
import type { MeldView } from './meld.js';
import type { HandResult } from './scoring.js';
import type { PerSeat, Seat } from './seat.js';

/** Something that just happened, used for animations, sounds and the game log. */
export type GameEvent =
    | { type: 'handStarted'; handNumber: number; dealer: Seat }
    | { type: 'drew'; seat: Seat; fromBack: boolean }
    | { type: 'discarded'; seat: Seat; tile: Tile }
    | { type: 'tingDeclared'; seat: Seat }
    | { type: 'claimed'; seat: Seat; meld: MeldView }
    | { type: 'declared'; seat: Seat; meld: MeldView }
    | { type: 'won'; result: HandResult }
    | { type: 'drawGame'; result: HandResult }
    | { type: 'matchEnded'; finalScores: PerSeat<number> };
