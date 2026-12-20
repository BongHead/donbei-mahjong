import type { TileId, TileKind } from '../tiles/tile.js';

export type SpecialSet = 'dragons' | 'winds';

/** An intent sent by a client. The server checks every action against its own legal actions. */
export type PlayerAction =
    | { type: 'discard'; tileId: TileId }
    /** Discard and declare ready (报听). Only offered when the `requireTing` rule is on. */
    | { type: 'ting'; tileId: TileId }
    | { type: 'chi'; tileIds: [TileId, TileId] }
    | { type: 'peng' }
    | { type: 'mingGang' }
    | { type: 'anGang'; kind: TileKind }
    | { type: 'buGang'; tileId: TileId }
    | { type: 'specialSet'; set: SpecialSet }
    | { type: 'hu' }
    | { type: 'pass' };

export type PlayerActionType = PlayerAction['type'];

/** What a player may do right now, computed by the server. The client only renders these. */
export type LegalAction =
    | { type: 'discard'; tileIds: TileId[] }
    | { type: 'ting'; tileIds: TileId[] }
    | { type: 'chi'; options: [TileId, TileId][] }
    | { type: 'peng' }
    | { type: 'mingGang' }
    | { type: 'hu' }
    | { type: 'pass' }
    | { type: 'anGang'; kinds: TileKind[] }
    | { type: 'buGang'; tileIds: TileId[] }
    | { type: 'specialSet'; sets: SpecialSet[] };
