import type { SpecialSet } from '@common/game/actions.js';
import type { MeldType } from '@common/game/meld.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import type { Seat } from '@common/game/seat.js';
import type { TileId, TileKind } from '@common/tiles/tile.js';
import { DRAGON_KINDS, isSuited, kindOf, rankOf, suitOf, WIND_KINDS } from './tiles.js';

/** A meld laid face up (or face down for an an gang) in front of a player. Each one takes one of the 4 meld slots. */
export interface ExposedMeld {
    type: MeldType;
    tiles: TileId[];
    /** The discard that was claimed to make it (chi, peng, ming gang). */
    claimedTileId?: TileId;
    /** Who discarded the claimed tile. */
    fromSeat?: Seat;
    specialSet?: SpecialSet;
}

export const MAX_MELDS = 4;

const GANG_TYPES: readonly MeldType[] = ['mingGang', 'anGang', 'buGang'];

export function isGang(meld: ExposedMeld): boolean {
    return GANG_TYPES.includes(meld.type);
}

/** Peng or any gang: counts as the required triplet (R1) and keeps peng peng hu possible. */
export function isTripletMeld(meld: ExposedMeld): boolean {
    return meld.type === 'peng' || isGang(meld);
}

/** Whether this meld opens the door (R4). */
export function opensDoor(meld: ExposedMeld, rules: RuleConfig): boolean {
    switch (meld.type) {
        case 'anGang':
            return rules.anGangOpensDoor;
        case 'specialSet':
            return rules.specialSetOpensDoor;
        default:
            return true;
    }
}

export function meldTileKinds(meld: ExposedMeld): TileKind[] {
    return meld.tiles.map(kindOf);
}

/** Throws if the meld's tiles don't match its type. */
export function validateMeld(meld: ExposedMeld): void {
    const kinds = meldTileKinds(meld).sort((a, b) => a - b);
    const fail = (reason: string): never => {
        throw new RangeError(`Invalid ${meld.type}: ${reason}`);
    };
    if (new Set(meld.tiles).size !== meld.tiles.length) fail('a tile appears twice');

    switch (meld.type) {
        case 'chi': {
            if (kinds.length !== 3) fail('needs 3 tiles');
            const [low] = kinds;
            const sameSuit = kinds.every((kind) => isSuited(kind) && suitOf(kind) === suitOf(low));
            if (!sameSuit || kinds[1] !== low + 1 || kinds[2] !== low + 2 || (rankOf(low) ?? 9) > 7) fail('needs 3 consecutive tiles of one suit');
            break;
        }
        case 'peng':
            if (kinds.length !== 3 || new Set(kinds).size !== 1) fail('needs 3 tiles of one kind');
            break;
        case 'mingGang':
        case 'anGang':
        case 'buGang':
            if (kinds.length !== 4 || new Set(kinds).size !== 1) fail('needs 4 tiles of one kind');
            break;
        case 'specialSet': {
            const expected = meld.specialSet === 'dragons' ? DRAGON_KINDS : meld.specialSet === 'winds' ? WIND_KINDS : fail('needs specialSet');
            if (kinds.join() !== expected.join()) fail(`needs exactly the ${meld.specialSet}`);
            break;
        }
    }
}
