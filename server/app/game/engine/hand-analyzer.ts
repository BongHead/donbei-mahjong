import { COPIES_PER_KIND, TILE_KIND_COUNT, type TileKind } from '@common/tiles/tile.js';
import { isSuited, rankOf, totalTiles, type KindCounts } from './tiles.js';

/**
 * Structural analysis of concealed tiles: splitting them into sets + a pair, and finding waits.
 *
 * This module only knows about shapes. Whether a shape is a *legal* win (RULES.md §5.2: triplet, three suits,
 * terminal/honor, open door) is decided by the rules layer, which can pass an `accept` filter to `findWaits`.
 */

/** A set formed from concealed tiles. For a shun, `kind` is its lowest tile. */
export interface ConcealedMeld {
    type: 'shun' | 'ke';
    kind: TileKind;
}

/** One way to split concealed tiles into sets + one pair. */
export interface Decomposition {
    pair: TileKind;
    melds: ConcealedMeld[];
}

/**
 * How the winning tile fits into a decomposition.
 * - `pair`: completes the pair (单吊, single wait)
 * - `triplet`: completes a ke (双碰, two-pair wait)
 * - `middle`: middle of a shun (夹, e.g. 1-3 waiting on 2)
 * - `edge`: completes 1-2-3 with the 3 or 7-8-9 with the 7 (边)
 * - `sides`: either end of a two-sided wait (两面, e.g. 2-3 waiting on 1 or 4)
 */
export type WinningTileRole = 'pair' | 'triplet' | 'middle' | 'edge' | 'sides';

const MAX_SHUN_START_RANK = 7;

/** The kinds a concealed meld is made of. */
export function meldKinds(meld: ConcealedMeld): TileKind[] {
    return meld.type === 'ke' ? [meld.kind, meld.kind, meld.kind] : [meld.kind, meld.kind + 1, meld.kind + 2];
}

/**
 * Every distinct way to split the tiles into sets + exactly one pair.
 *
 * The tile count must be 3n + 2 (2, 5, 8, 11 or 14). Otherwise the result is empty. `111222333` style hands
 * return several decompositions, because the rules may score each one differently.
 */
export function decompose(counts: KindCounts): Decomposition[] {
    assertValidCounts(counts);
    if (totalTiles(counts) % 3 !== 2) return [];

    const work = [...counts];
    const results = new Map<string, Decomposition>();
    for (let pair = 0; pair < TILE_KIND_COUNT; pair++) {
        if (work[pair] < 2) continue;
        work[pair] -= 2;
        for (const melds of splitIntoMelds(work)) {
            const decomposition = { pair, melds: sortMelds(melds) };
            results.set(decompositionKey(decomposition), decomposition);
        }
        work[pair] += 2;
    }
    return [...results.values()];
}

/** Whether the tiles form sets + one pair, ignoring the rules' extra requirements. */
export function isCompleteShape(counts: KindCounts): boolean {
    return decompose(counts).length > 0;
}

/**
 * The tile kinds that would complete the hand, in kind order.
 *
 * `counts` must hold 3n + 1 tiles (a hand waiting for its last tile). Kinds the hand already holds all 4 copies of
 * are skipped. `accept` lets the rules layer drop completions that aren't legal wins.
 */
export function findWaits(counts: KindCounts, accept: (completed: KindCounts, winningKind: TileKind) => boolean = () => true): TileKind[] {
    assertValidCounts(counts);
    if (totalTiles(counts) % 3 !== 1) return [];

    const waits: TileKind[] = [];
    const work = [...counts];
    for (let kind = 0; kind < TILE_KIND_COUNT; kind++) {
        if (work[kind] >= COPIES_PER_KIND) continue;
        work[kind]++;
        if (isCompleteShape(work) && accept([...work], kind)) waits.push(kind);
        work[kind]--;
    }
    return waits;
}

/** Every role the winning tile can play in this decomposition (more than one if several sets contain it). */
export function winningTileRoles(decomposition: Decomposition, winningKind: TileKind): WinningTileRole[] {
    const roles = new Set<WinningTileRole>();
    if (decomposition.pair === winningKind) roles.add('pair');
    for (const meld of decomposition.melds) {
        if (meld.type === 'ke') {
            if (meld.kind === winningKind) roles.add('triplet');
            continue;
        }
        const offset = winningKind - meld.kind;
        if (offset < 0 || offset > 2) continue;
        const startRank = rankOf(meld.kind);
        if (offset === 1) roles.add('middle');
        else if ((offset === 2 && startRank === 1) || (offset === 0 && startRank === MAX_SHUN_START_RANK)) roles.add('edge');
        else roles.add('sides');
    }
    return [...roles];
}

/**
 * All ways to split `counts` entirely into sets. `counts` is restored before returning.
 *
 * The lowest remaining kind must start a set: either a ke of it, or a shun beginning with it.
 */
function splitIntoMelds(counts: KindCounts, from = 0, current: ConcealedMeld[] = [], results: ConcealedMeld[][] = []): ConcealedMeld[][] {
    let kind = from;
    while (kind < TILE_KIND_COUNT && counts[kind] === 0) kind++;
    if (kind === TILE_KIND_COUNT) {
        results.push([...current]);
        return results;
    }

    if (counts[kind] >= 3) {
        counts[kind] -= 3;
        current.push({ type: 'ke', kind });
        splitIntoMelds(counts, kind, current, results);
        current.pop();
        counts[kind] += 3;
    }

    if (canStartShun(kind) && counts[kind + 1] > 0 && counts[kind + 2] > 0) {
        counts[kind]--;
        counts[kind + 1]--;
        counts[kind + 2]--;
        current.push({ type: 'shun', kind });
        splitIntoMelds(counts, kind, current, results);
        current.pop();
        counts[kind]++;
        counts[kind + 1]++;
        counts[kind + 2]++;
    }
    return results;
}

function canStartShun(kind: TileKind): boolean {
    const rank = rankOf(kind);
    return isSuited(kind) && rank !== null && rank <= MAX_SHUN_START_RANK;
}

function sortMelds(melds: ConcealedMeld[]): ConcealedMeld[] {
    return [...melds].sort((a, b) => a.kind - b.kind || a.type.localeCompare(b.type));
}

function decompositionKey(decomposition: Decomposition): string {
    return `${decomposition.pair}|${decomposition.melds.map((meld) => `${meld.type}${meld.kind}`).join(',')}`;
}

function assertValidCounts(counts: KindCounts): void {
    if (counts.length !== TILE_KIND_COUNT) throw new RangeError(`Expected ${TILE_KIND_COUNT} kind counts, got ${counts.length}`);
    for (const count of counts) {
        if (!Number.isInteger(count) || count < 0 || count > COPIES_PER_KIND) throw new RangeError(`Invalid kind count ${count}`);
    }
}
