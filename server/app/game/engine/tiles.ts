import {
    COPIES_PER_KIND,
    FIRST_DRAGON_KIND,
    FIRST_WIND_KIND,
    SUITS,
    TILE_COUNT,
    TILE_KIND_COUNT,
    type Suit,
    type Tile,
    type TileGroup,
    type TileId,
    type TileKind,
} from '@common/tiles/tile.js';

/** Number of ranks in a suit. */
export const SUIT_SIZE = 9;

export const WIND_KINDS: readonly TileKind[] = [27, 28, 29, 30];
export const DRAGON_KINDS: readonly TileKind[] = [31, 32, 33];
export const ALL_TILE_IDS: readonly TileId[] = Array.from({ length: TILE_COUNT }, (_, id) => id);

/** How many tiles of each kind a group of tiles holds, indexed by TileKind (length 34). */
export type KindCounts = number[];

export function isValidKind(kind: number): boolean {
    return Number.isInteger(kind) && kind >= 0 && kind < TILE_KIND_COUNT;
}

export function isValidTileId(id: number): boolean {
    return Number.isInteger(id) && id >= 0 && id < TILE_COUNT;
}

export function kindOf(id: TileId): TileKind {
    return Math.floor(id / COPIES_PER_KIND);
}

export function toTile(id: TileId): Tile {
    return { id, kind: kindOf(id) };
}

export function isSuited(kind: TileKind): boolean {
    return kind < FIRST_WIND_KIND;
}

export function isWind(kind: TileKind): boolean {
    return kind >= FIRST_WIND_KIND && kind < FIRST_DRAGON_KIND;
}

export function isDragon(kind: TileKind): boolean {
    return kind >= FIRST_DRAGON_KIND && kind < TILE_KIND_COUNT;
}

export function isHonor(kind: TileKind): boolean {
    return kind >= FIRST_WIND_KIND;
}

/** The suit of a suited tile, or null for winds and dragons. */
export function suitOf(kind: TileKind): Suit | null {
    return isSuited(kind) ? SUITS[Math.floor(kind / SUIT_SIZE)] : null;
}

export function groupOf(kind: TileKind): TileGroup {
    if (isWind(kind)) return 'wind';
    if (isDragon(kind)) return 'dragon';
    return SUITS[Math.floor(kind / SUIT_SIZE)];
}

/** Rank 1-9 of a suited tile, or null for winds and dragons. */
export function rankOf(kind: TileKind): number | null {
    return isSuited(kind) ? (kind % SUIT_SIZE) + 1 : null;
}

export function kindFromSuitRank(suit: Suit, rank: number): TileKind {
    if (!Number.isInteger(rank) || rank < 1 || rank > SUIT_SIZE) throw new RangeError(`Invalid rank ${rank}`);
    return SUITS.indexOf(suit) * SUIT_SIZE + rank - 1;
}

/** A 1 or 9 of a suit. */
export function isTerminal(kind: TileKind): boolean {
    const rank = rankOf(kind);
    return rank === 1 || rank === SUIT_SIZE;
}

/** "幺九" tiles: 1s, 9s, winds and dragons (RULES.md §1). */
export function isTerminalOrHonor(kind: TileKind): boolean {
    return isHonor(kind) || isTerminal(kind);
}

export function emptyCounts(): KindCounts {
    return Array.from({ length: TILE_KIND_COUNT }, () => 0);
}

export function countKinds(kinds: Iterable<TileKind>): KindCounts {
    const counts = emptyCounts();
    for (const kind of kinds) {
        if (!isValidKind(kind)) throw new RangeError(`Invalid tile kind ${kind}`);
        counts[kind]++;
    }
    return counts;
}

export function countTiles(ids: Iterable<TileId>): KindCounts {
    const kinds: TileKind[] = [];
    for (const id of ids) {
        if (!isValidTileId(id)) throw new RangeError(`Invalid tile id ${id}`);
        kinds.push(kindOf(id));
    }
    return countKinds(kinds);
}

/** Expands counts back into a sorted list of kinds. */
export function countsToKinds(counts: KindCounts): TileKind[] {
    return counts.flatMap((count, kind) => Array.from({ length: count }, () => kind));
}

export function totalTiles(counts: KindCounts): number {
    return counts.reduce((sum, count) => sum + count, 0);
}
