import { TILE_KIND_COUNT } from '@common/tiles/tile.js';
import {
    ALL_TILE_IDS,
    countKinds,
    countsToKinds,
    countTiles,
    groupOf,
    isDragon,
    isHonor,
    isTerminalOrHonor,
    isWind,
    kindFromSuitRank,
    kindOf,
    rankOf,
    suitOf,
    totalTiles,
} from './tiles.js';

describe('tiles', () => {
    it('maps the 136 tile ids onto 34 kinds, 4 copies each', () => {
        expect(ALL_TILE_IDS).toHaveLength(136);
        const counts = countTiles(ALL_TILE_IDS);
        expect(counts).toHaveLength(TILE_KIND_COUNT);
        expect(counts.every((count) => count === 4)).toBe(true);
        expect(kindOf(0)).toBe(0);
        expect(kindOf(3)).toBe(0);
        expect(kindOf(4)).toBe(1);
        expect(kindOf(135)).toBe(33);
    });

    it('knows suits, ranks and groups', () => {
        expect(suitOf(0)).toBe('wan');
        expect(suitOf(9)).toBe('tiao');
        expect(suitOf(26)).toBe('bing');
        expect(suitOf(27)).toBeNull();
        expect(rankOf(13)).toBe(5);
        expect(rankOf(31)).toBeNull();
        expect(groupOf(28)).toBe('wind');
        expect(groupOf(32)).toBe('dragon');
        expect(kindFromSuitRank('bing', 9)).toBe(26);
        expect(() => kindFromSuitRank('wan', 10)).toThrow(RangeError);
    });

    it('classifies winds, dragons and honors', () => {
        expect([27, 28, 29, 30].every(isWind)).toBe(true);
        expect([31, 32, 33].every(isDragon)).toBe(true);
        expect(isWind(31)).toBe(false);
        expect(isHonor(26)).toBe(false);
        expect(isHonor(27)).toBe(true);
    });

    it('has 13 terminal-or-honor kinds: 1s and 9s of each suit, 4 winds, 3 dragons', () => {
        const kinds = Array.from({ length: TILE_KIND_COUNT }, (_, kind) => kind).filter(isTerminalOrHonor);
        expect(kinds).toEqual([0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]);
    });

    it('converts between kinds and counts', () => {
        const counts = countKinds([5, 0, 5, 33]);
        expect(counts[5]).toBe(2);
        expect(totalTiles(counts)).toBe(4);
        expect(countsToKinds(counts)).toEqual([0, 5, 5, 33]);
        expect(() => countKinds([34])).toThrow(RangeError);
        expect(() => countTiles([136])).toThrow(RangeError);
    });
});
