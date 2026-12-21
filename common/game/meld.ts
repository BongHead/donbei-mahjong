import type { Tile } from '../tiles/tile.js';
import type { SpecialSet } from './actions.js';
import type { Seat } from './seat.js';

export type MeldType = 'chi' | 'peng' | 'mingGang' | 'anGang' | 'buGang' | 'specialSet';

export interface MeldView {
    type: MeldType;
    /** Empty when `hidden` (an opponent's an gang while the hand is being played). */
    tiles: Tile[];
    /** True for an opponent's an gang while the hand is played: the server doesn't say which tiles it holds, and it is drawn face down. */
    hidden?: boolean;
    /** The claimed discard (chi, peng, ming gang). It's drawn upright like the others; the game log uses it. */
    claimedTileId?: number;
    /** Seat the claimed tile came from. */
    fromSeat?: Seat;
    specialSet?: SpecialSet;
}
