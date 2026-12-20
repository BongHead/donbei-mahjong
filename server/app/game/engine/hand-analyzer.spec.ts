import { TILE_KIND_COUNT } from '@common/tiles/tile.js';
import { decompose, findWaits, isCompleteShape, meldKinds, winningTileRoles, type Decomposition } from './hand-analyzer.js';
import { formatKinds, parseKinds } from './notation.js';
import { seededRng } from './rng.js';
import { countKinds, emptyCounts } from './tiles.js';

const counts = (notation: string): number[] => countKinds(parseKinds(notation));
const describeDecomposition = (decomposition: Decomposition): string =>
    [
        `pair ${formatKinds([decomposition.pair, decomposition.pair])}`,
        ...decomposition.melds.map((meld) => `${meld.type} ${formatKinds(meldKinds(meld))}`),
    ].join(' | ');
const waits = (notation: string): string => formatKinds(findWaits(counts(notation)));

describe('decompose', () => {
    it('splits a plain winning hand one way', () => {
        const result = decompose(counts('123w 456t 789b 111z 55z'));
        expect(result.map(describeDecomposition)).toEqual(['pair 55z | shun 123w | shun 456t | shun 789b | ke 111z']);
    });

    it('returns every split of an ambiguous hand', () => {
        const result = decompose(counts('111222333w 789t 11b')).map(describeDecomposition);
        expect(result).toHaveLength(2);
        expect(result).toContain('pair 11b | ke 111w | ke 222w | ke 333w | shun 789t');
        expect(result).toContain('pair 11b | shun 123w | shun 123w | shun 123w | shun 789t');
    });

    it('does not list the same split twice when a kind has 4 copies', () => {
        const result = decompose(counts('111123w 55b')).map(describeDecomposition);
        expect(result).toEqual(['pair 55b | ke 111w | shun 123w']);
    });

    it('considers every possible pair', () => {
        const result = decompose(counts('11123w')).map(describeDecomposition);
        expect(result).toEqual(['pair 11w | shun 123w']);
        expect(decompose(counts('1112w')).length).toBe(0);
        expect(decompose(counts('22234w')).map(describeDecomposition)).toEqual(['pair 22w | shun 234w']);
        expect(decompose(counts('11122w')).map(describeDecomposition)).toEqual(['pair 22w | ke 111w']);
    });

    it('works on smaller concealed hands (when melds are exposed)', () => {
        expect(decompose(counts('11w')).map(describeDecomposition)).toEqual(['pair 11w']);
        expect(isCompleteShape(counts('123w 55b'))).toBe(true);
        expect(isCompleteShape(counts('666z 77z'))).toBe(true);
    });

    it('never makes sequences from honors or across suits', () => {
        expect(isCompleteShape(counts('123z 55b'))).toBe(false);
        expect(isCompleteShape(counts('567z 55b'))).toBe(false);
        expect(isCompleteShape(counts('89w 1t 55b'))).toBe(false);
        expect(isCompleteShape(counts('9w 12t 55b'))).toBe(false);
        expect(isCompleteShape(counts('789w 55b'))).toBe(true);
    });

    it('rejects incomplete hands and wrong tile counts', () => {
        expect(decompose(counts('123w 456t 789b 11z 23z'))).toEqual([]);
        expect(decompose(counts('123w 456t 789b 11z 2z'))).toEqual([]);
        expect(decompose(emptyCounts())).toEqual([]);
    });

    it('rejects malformed counts', () => {
        expect(() => decompose([1, 2, 3])).toThrow(RangeError);
        const tooMany = emptyCounts();
        tooMany[0] = 5;
        expect(() => decompose(tooMany)).toThrow(RangeError);
    });

    it('does not modify its input', () => {
        const input = counts('111222333w 789t 11b');
        const copy = [...input];
        decompose(input);
        expect(input).toEqual(copy);
    });
});

describe('findWaits', () => {
    it('finds single waits', () => {
        expect(waits('123w 456t 789b 1z')).toBe('1z'); // 单吊 pair wait
        expect(waits('13w 456t 789b 55z')).toBe('2w'); // 夹 middle wait
        expect(waits('12w 456t 789b 55z')).toBe('3w'); // 边 edge wait
        expect(waits('89w 456t 789b 55z')).toBe('7w'); // 边 edge wait
    });

    it('finds two-sided and two-pair waits', () => {
        expect(waits('23w 456t 789b 55z')).toBe('14w');
        expect(waits('11w 456t 789b 55z')).toBe('1w 5z');
    });

    it('finds all nine waits of the nine gates shape', () => {
        expect(waits('1112345678999w')).toBe('123456789w');
    });

    it('works with exposed melds (4 concealed tiles)', () => {
        expect(waits('1123w')).toBe('14w');
        expect(waits('5z')).toBe('5z');
    });

    it('skips a kind the hand already holds all 4 copies of', () => {
        expect(waits('1111w 2w 456t 789b 55z')).toBe('3w');
    });

    it('returns nothing for a hand that is not ready, or the wrong size', () => {
        expect(waits('159w 159t 159b 1234z')).toBe('');
        expect(waits('123w 456t 789b 55z')).toBe('');
    });

    it('applies the accept filter from the rules layer', () => {
        const result = findWaits(counts('23w 456t 789b 55z'), (_completed, winningKind) => winningKind !== 0);
        expect(formatKinds(result)).toBe('4w');
    });
});

describe('winningTileRoles', () => {
    const only = (notation: string): Decomposition => {
        const result = decompose(counts(notation));
        expect(result).toHaveLength(1);
        return result[0];
    };
    const hand = only('123w 789t 456b 111z 55z');

    it('identifies the pair, triplet, middle, edge and sides roles', () => {
        expect(winningTileRoles(hand, 31)).toEqual(['pair']);
        expect(winningTileRoles(hand, 27)).toEqual(['triplet']);
        expect(winningTileRoles(hand, 1)).toEqual(['middle']);
        expect(winningTileRoles(hand, 2)).toEqual(['edge']); // 3w completing 1-2-3
        expect(winningTileRoles(hand, 15)).toEqual(['edge']); // 7t completing 7-8-9
        expect(winningTileRoles(hand, 0)).toEqual(['sides']); // 1w completing 2-3
        expect(winningTileRoles(hand, 17)).toEqual(['sides']); // 9t completing 7-8
        expect(winningTileRoles(hand, 21)).toEqual(['sides']); // 4b completing 5-6
    });

    it('lists every role when the winning kind is in several sets', () => {
        const roles = winningTileRoles(only('123w 345w 789t 111z 55z'), 2);
        expect(roles.sort()).toEqual(['edge', 'sides']);
    });

    it('returns nothing for a kind outside the hand', () => {
        expect(winningTileRoles(hand, 33)).toEqual([]);
    });
});

describe('hand analyzer properties (random hands)', () => {
    const rng = seededRng(2026);

    /** A random hand built from `meldCount` random sets + a pair, never using more than 4 copies of a kind. */
    const randomWinningHand = (meldCount: number): number[] => {
        for (;;) {
            const hand = emptyCounts();
            const pair = rng.nextInt(TILE_KIND_COUNT);
            hand[pair] += 2;
            for (let i = 0; i < meldCount; i++) {
                if (rng.nextInt(2) === 0) {
                    hand[rng.nextInt(TILE_KIND_COUNT)] += 3;
                } else {
                    const start = rng.nextInt(3) * 9 + rng.nextInt(7);
                    hand[start]++;
                    hand[start + 1]++;
                    hand[start + 2]++;
                }
            }
            if (hand.every((count) => count <= 4)) return hand;
        }
    };

    it('always decomposes a hand built from sets, and every split adds back up to the hand', () => {
        for (let i = 0; i < 500; i++) {
            const hand = randomWinningHand(1 + rng.nextInt(4));
            const result = decompose(hand);
            expect(result.length).toBeGreaterThan(0);
            for (const decomposition of result) {
                const rebuilt = countKinds([decomposition.pair, decomposition.pair, ...decomposition.melds.flatMap(meldKinds)]);
                expect(rebuilt).toEqual(hand);
            }
        }
    });

    it('finds the removed tile among the waits', () => {
        for (let i = 0; i < 500; i++) {
            const hand = randomWinningHand(4);
            const held = hand.flatMap((count, kind) => (count > 0 ? [kind] : []));
            const removed = held[rng.nextInt(held.length)];
            hand[removed]--;
            expect(findWaits(hand)).toContain(removed);
        }
    });
});
