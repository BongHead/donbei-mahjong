import { COPIES_PER_KIND, TILE_COUNT, type TileId, type TileKind } from '@common/tiles/tile.js';
import { cryptoRng, shuffle, type Rng } from './rng.js';
import { ALL_TILE_IDS, isValidKind, isValidTileId, kindOf } from './tiles.js';

/**
 * The wall, as an immutable value.
 *
 * Normal draws take `tiles[front]` and move `front` forward. Gang replacement draws take `tiles[back - 1]`
 * and move `back` backward. The tiles still in the wall are `tiles[front..back)`.
 */
export interface Wall {
    readonly tiles: readonly TileId[];
    readonly front: number;
    readonly back: number;
}

export interface WallDraw {
    tileId: TileId;
    wall: Wall;
}

export function createWall(rng: Rng = cryptoRng): Wall {
    return { tiles: shuffle(ALL_TILE_IDS, rng), front: 0, back: TILE_COUNT };
}

/** A wall in an exact order. The order must hold every tile id 0..135 once. */
export function createWallFromOrder(order: readonly TileId[]): Wall {
    if (order.length !== TILE_COUNT) throw new RangeError(`A wall needs ${TILE_COUNT} tiles, got ${order.length}`);
    const seen = new Set<TileId>();
    for (const id of order) {
        if (!isValidTileId(id)) throw new RangeError(`Invalid tile id ${id}`);
        if (seen.has(id)) throw new RangeError(`Tile id ${id} appears twice`);
        seen.add(id);
    }
    return { tiles: [...order], front: 0, back: TILE_COUNT };
}

/**
 * A wall that deals chosen kinds, for tests and the development rigged-wall mode.
 *
 * `frontKinds` come out of `drawFront` in that order, and `backKinds` come out of `drawBack` in that order.
 * Every other tile is shuffled into the middle with `rng`.
 */
export function createRiggedWall(frontKinds: readonly TileKind[], backKinds: readonly TileKind[] = [], rng: Rng = cryptoRng): Wall {
    const unused = new Map<TileKind, TileId[]>();
    for (const id of ALL_TILE_IDS) {
        const kind = kindOf(id);
        unused.set(kind, [...(unused.get(kind) ?? []), id]);
    }
    const take = (kind: TileKind): TileId => {
        if (!isValidKind(kind)) throw new RangeError(`Invalid tile kind ${kind}`);
        const id = unused.get(kind)?.shift();
        if (id === undefined) throw new RangeError(`Rigged wall asks for more than ${COPIES_PER_KIND} tiles of kind ${kind}`);
        return id;
    };

    const front = frontKinds.map(take);
    const back = backKinds.map(take);
    const middle = shuffle([...unused.values()].flat(), rng);
    return createWallFromOrder([...front, ...middle, ...back.reverse()]);
}

export function wallRemaining(wall: Wall): number {
    return wall.back - wall.front;
}

export function isWallEmpty(wall: Wall): boolean {
    return wallRemaining(wall) === 0;
}

/** Normal draw, from the front of the wall. */
export function drawFront(wall: Wall): WallDraw {
    if (isWallEmpty(wall)) throw new RangeError('The wall is empty');
    return { tileId: wall.tiles[wall.front], wall: { ...wall, front: wall.front + 1 } };
}

/** Gang replacement draw, from the back of the wall. */
export function drawBack(wall: Wall): WallDraw {
    if (isWallEmpty(wall)) throw new RangeError('The wall is empty');
    return { tileId: wall.tiles[wall.back - 1], wall: { ...wall, back: wall.back - 1 } };
}
