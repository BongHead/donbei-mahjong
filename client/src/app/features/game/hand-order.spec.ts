import { mergeHandOrder, sortedHandOrder } from './hand-order';

const tile = (id: number) => ({ id, kind: Math.floor(id / 4) });

describe('hand order', () => {
    it('sorts by kind with the drawn tile last', () => {
        expect(sortedHandOrder([tile(40), tile(4), tile(100), tile(0)], 4)).toEqual([0, 40, 100, 4]);
        expect(sortedHandOrder([tile(40), tile(4)], null)).toEqual([4, 40]);
    });

    it('keeps the player’s own order for tiles still in hand', () => {
        expect(mergeHandOrder([100, 0, 40], [tile(0), tile(40), tile(100)], null)).toEqual([100, 0, 40]);
    });

    it('drops discarded tiles and appends new ones sorted, drawn tile last', () => {
        const previous = [100, 0, 40, 8];
        const hand = [tile(0), tile(40), tile(100), tile(60), tile(20), tile(12)];
        expect(mergeHandOrder(previous, hand, 12)).toEqual([100, 0, 40, 20, 60, 12]);
    });

    it('moves the previous drawn tile into place once it is kept', () => {
        expect(mergeHandOrder([0, 40, 12], [tile(0), tile(40), tile(12), tile(80)], 80)).toEqual([0, 40, 12, 80]);
    });
});
