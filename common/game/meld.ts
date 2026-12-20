import type { Tile } from '../tiles/tile.js';
import type { SpecialSet } from './actions.js';
import type { Seat } from './seat.js';

export type MeldType = 'chi' | 'peng' | 'mingGang' | 'anGang' | 'buGang' | 'specialSet';

export interface MeldView {
    type: MeldType;
    /** Empty when `hidden` (an opponent's an gang while the hand is being played). */
    tiles: Tile[];
    /** True for an an gang shown face down. */
    hidden?: boolean;
    /** The claimed discard, shown turned sideways (chi, peng, ming gang). */
    claimedTileId?: number;
    /** Seat the claimed tile came from. */
    fromSeat?: Seat;
    specialSet?: SpecialSet;
}
