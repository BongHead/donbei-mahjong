import type { Tile, TileId } from '@common/tiles/tile';

/**
 * The order the player sees their concealed tiles in. Rearranging tiles is display-only and never sent to the server.
 *
 * Tiles still in hand keep the player's order. New tiles from a claim or a gang go at the end, sorted. The drawn tile
 * always comes last, set slightly apart, as at a real table.
 */
export function mergeHandOrder(previous: readonly TileId[], hand: readonly Tile[], drawn: TileId | null): TileId[] {
    const inHand = new Set(hand.map((tile) => tile.id));
    const kept = previous.filter((id) => inHand.has(id) && id !== drawn);
    const keptSet = new Set(kept);
    const added = hand
        .filter((tile) => !keptSet.has(tile.id) && tile.id !== drawn)
        .sort((a, b) => a.kind - b.kind || a.id - b.id)
        .map((tile) => tile.id);
    return drawn !== null && inHand.has(drawn) ? [...kept, ...added, drawn] : [...kept, ...added];
}

/** Sorted by kind, drawn tile last. */
export function sortedHandOrder(hand: readonly Tile[], drawn: TileId | null): TileId[] {
    return mergeHandOrder([], hand, drawn);
}
