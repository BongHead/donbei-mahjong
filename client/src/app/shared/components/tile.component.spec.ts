import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TILE_KIND_COUNT } from '@common/tiles/tile';
import { TILE_LABELS } from '@common/tiles/tile-consts';
import { TileComponent } from './tile.component';

@Component({
    imports: [TileComponent],
    template: `<app-tile [kind]="kind()" />`,
})
class HostComponent {
    readonly kind = signal<number | null>(0);
}

describe('TileComponent', () => {
    const render = async (kind: number | null): Promise<HTMLElement> => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.componentInstance.kind.set(kind);
        await fixture.whenStable();
        return (fixture.nativeElement as HTMLElement).querySelector('app-tile') as HTMLElement;
    };

    it('shows the image for the tile kind, with its name as alt text', async () => {
        const image = (await render(11)).querySelector('img');
        expect(image?.getAttribute('src')).toBe('/tiles/tiao-3.png');
        expect(image?.getAttribute('alt')).toBe('3 Bamboo');
    });

    it('uses the expected file names for honors', async () => {
        expect((await render(27)).querySelector('img')?.getAttribute('src')).toBe('/tiles/wind-east.png');
        expect((await render(31)).querySelector('img')?.getAttribute('src')).toBe('/tiles/dragon-red.png');
        expect((await render(33)).querySelector('img')?.getAttribute('src')).toBe('/tiles/dragon-white.png');
    });

    it('has an image file name for every tile kind', () => {
        const names = TILE_LABELS.map((label) => label.asset);
        expect(names).toHaveLength(TILE_KIND_COUNT);
        expect(new Set(names).size).toBe(TILE_KIND_COUNT);
    });

    it('shows a face-down tile without revealing anything', async () => {
        const tile = await render(null);
        expect(tile.classList).toContain('back');
        expect(tile.querySelector('img')).toBeNull();
        expect(tile.textContent?.trim()).toBe('Face-down tile');
    });
});
