/**
 * Tile identity.
 *
 * - `TileKind` (0..33) is *what* the tile is. 0-8 wan 1-9, 9-17 tiao 1-9, 18-26 bing 1-9,
 *   27-30 winds East/South/West/North, 31-33 dragons Red/Green/White.
 * - `TileId` (0..135) is *which physical tile*. `kind = Math.floor(id / 4)`. Drag-and-drop and
 *   animations follow a specific tile by id.
 */
export type TileKind = number;
export type TileId = number;

export interface Tile {
    id: TileId;
    kind: TileKind;
}

export const SUITS = ['wan', 'tiao', 'bing'] as const;
export type Suit = (typeof SUITS)[number];
export type TileGroup = Suit | 'wind' | 'dragon';

export const COPIES_PER_KIND = 4;
export const TILE_KIND_COUNT = 34;
export const TILE_COUNT = TILE_KIND_COUNT * COPIES_PER_KIND;

export const FIRST_WIND_KIND: TileKind = 27;
export const FIRST_DRAGON_KIND: TileKind = 31;
