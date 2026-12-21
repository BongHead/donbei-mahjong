import { TestBed } from '@angular/core/testing';
import type { MeldView } from '@common/game/meld';
import type { Tile } from '@common/tiles/tile';
import { MeldGroupComponent } from './meld-group.component';

const tile = (id: number, kind = 4): Tile => ({ id, kind }) as Tile;

describe('MeldGroupComponent', () => {
    const render = async (meld: MeldView) => {
        const fixture = TestBed.createComponent(MeldGroupComponent);
        fixture.componentRef.setInput('meld', meld);
        await fixture.whenStable();
        const tiles = [...(fixture.nativeElement as HTMLElement).querySelectorAll('app-tile')];
        return { tiles, backs: tiles.filter((element) => element.classList.contains('back')) };
    };

    it('draws a claimed meld upright, all tiles face up', async () => {
        const { tiles, backs } = await render({ type: 'peng', tiles: [tile(0), tile(1), tile(2)], claimedTileId: 1, fromSeat: 0 });
        expect(tiles).toHaveLength(3);
        expect(backs).toHaveLength(0);
        expect(tiles.some((element) => element.classList.contains('rotated'))).toBe(false);
    });

    it('shows your own an gang face up (the server sends its tiles only to you, or to everyone once the hand is over)', async () => {
        const { tiles, backs } = await render({ type: 'anGang', tiles: [tile(0), tile(1), tile(2), tile(3)] });
        expect(tiles).toHaveLength(4);
        expect(backs).toHaveLength(0);
    });

    it("lays all 4 tiles of an opponent's an gang face down", async () => {
        const { tiles, backs } = await render({ type: 'anGang', tiles: [], hidden: true });
        expect(tiles).toHaveLength(4);
        expect(backs).toHaveLength(4);
    });
});
