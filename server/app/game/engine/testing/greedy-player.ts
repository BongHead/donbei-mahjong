import type { LegalAction, PlayerAction } from '@common/game/actions.js';
import type { TileId } from '@common/tiles/tile.js';
import type { Rng } from '../rng.js';
import { countTiles, isSuited, kindOf, suitOf } from '../tiles.js';

/**
 * Test-only: a simple greedy player, good enough to finish hands with wins as well as draws: always wins when it can, usually
 * claims (which opens the door and makes triplets), and discards its most isolated tile.
 */
export function greedyAction(options: LegalAction[], concealed: readonly TileId[], rng: Rng): PlayerAction {
    const pick = <T>(items: readonly T[]): T => items[rng.nextInt(items.length)];
    const find = <T extends LegalAction['type']>(type: T) =>
        options.find((option) => option.type === type) as Extract<LegalAction, { type: T }> | undefined;
    if (find('hu')) return { type: 'hu' };
    const keen = rng.nextInt(5) > 0;
    const gang = find('mingGang') ?? find('peng');
    if (gang && keen) return { type: gang.type };
    const chi = find('chi');
    if (chi && keen) return { type: 'chi', tileIds: pick(chi.options) };
    if (find('pass')) return { type: 'pass' };

    const anGang = find('anGang');
    if (anGang && keen) return { type: 'anGang', kind: pick(anGang.kinds) };
    const buGang = find('buGang');
    if (buGang && keen) return { type: 'buGang', tileId: pick(buGang.tileIds) };
    const special = find('specialSet');
    if (special && keen) return { type: 'specialSet', set: pick(special.sets) };

    const ting = find('ting');
    const discard = find('discard') as Extract<LegalAction, { type: 'discard' }>;
    const counts = countTiles(concealed);
    const usefulness = (id: number): number => {
        const kind = kindOf(id);
        let score = 3 * (counts[kind] - 1) + rng.nextInt(2);
        if (isSuited(kind)) {
            for (const [offset, weight] of [
                [-2, 1],
                [-1, 2],
                [1, 2],
                [2, 1],
            ]) {
                const other = kind + offset;
                if (other >= 0 && other < 27 && suitOf(other) === suitOf(kind) && counts[other] > 0) score += weight;
            }
        }
        return score;
    };
    const candidates = ting ? ting.tileIds : discard.tileIds;
    const tileId = [...candidates].sort((a, b) => usefulness(a) - usefulness(b))[0];
    return { type: ting ? 'ting' : 'discard', tileId };
}
