import { TestBed } from '@angular/core/testing';
import type { PerSeat } from '@common/game/seat';
import type { Tile } from '@common/tiles/tile';
import { DiscardHeapComponent, HOLE, throwTiles } from './discard-heap.component';

const tile = (id: number): Tile => ({ id, kind: Math.floor(id / 4) }) as Tile;
/** Seat 0 threw 3 tiles, seat 1 two, seat 2 two, seat 3 one. */
const DISCARDS: PerSeat<Tile[]> = [[tile(0), tile(4), tile(8)], [tile(1), tile(5)], [tile(2), tile(6)], [tile(3)]];

describe('throwTiles', () => {
    it('puts every discard in the heap, in turn order from the first seat, later throws on top', () => {
        const thrown = throwTiles(DISCARDS, 2, 1, false);
        expect(thrown.map((item) => item.tile.id)).toEqual([2, 3, 0, 1, 6, 4, 5, 8]);
        expect(thrown.map((item) => item.layer)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        for (const item of thrown) {
            expect(item.x).toBeGreaterThanOrEqual(0);
            expect(item.x).toBeLessThan(1);
            expect(item.y).toBeGreaterThanOrEqual(0);
            expect(item.y).toBeLessThan(1);
            expect(Math.abs(item.angle)).toBeLessThanOrEqual(180);
        }
    });

    it('never moves a tile that is already down, and lays it differently in another hand', () => {
        const before = throwTiles(DISCARDS, 0, 3, false).find((item) => item.tile.id === 5);
        const more: PerSeat<Tile[]> = [[...DISCARDS[0], tile(12)], DISCARDS[1], DISCARDS[2], DISCARDS[3]];
        const after = throwTiles(more, 0, 3, false).find((item) => item.tile.id === 5);
        expect(after).toMatchObject({ x: before!.x, y: before!.y, angle: before!.angle });
        const nextHand = throwTiles(DISCARDS, 0, 4, false).find((item) => item.tile.id === 5);
        expect([nextHand!.x, nextHand!.y]).not.toEqual([before!.x, before!.y]);
    });

    it('mostly keeps the middle free when asked', () => {
        const many = [0, 1, 2, 3].map((seat) => Array.from({ length: 20 }, (_, index) => tile(seat + 4 * index))) as PerSeat<Tile[]>;
        const inMiddle = (items: ReturnType<typeof throwTiles>) =>
            items.filter((item) => Math.abs(item.x - 0.5) < HOLE.x && Math.abs(item.y - 0.5) < HOLE.y).length;
        expect(inMiddle(throwTiles(many, 0, 1, true))).toBe(0);
        expect(inMiddle(throwTiles(many, 0, 1, false))).toBeGreaterThan(0);
    });
});

describe('DiscardHeapComponent', () => {
    it('shows every discard and keeps the claimable one highlighted on top', async () => {
        const fixture = TestBed.createComponent(DiscardHeapComponent);
        fixture.componentRef.setInput('discards', DISCARDS);
        fixture.componentRef.setInput('claimableId', 8);
        await fixture.whenStable();
        const tiles = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('app-tile')];
        expect(tiles).toHaveLength(8);
        const claimable = tiles.find((element) => element.classList.contains('highlight'));
        expect(claimable?.style.zIndex).toBe('1000');
        expect(tiles.every((element) => element.style.rotate.endsWith('deg'))).toBe(true);
    });
});
