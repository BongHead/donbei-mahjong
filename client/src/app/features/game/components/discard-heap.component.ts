import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { PerSeat, Seat } from '@common/game/seat';
import type { Tile } from '@common/tiles/tile';
import { I18nService } from '@app/core/i18n/i18n.service';
import { TileComponent } from '@app/shared/components/tile.component';

export interface ThrownTile {
    tile: Tile;
    /** 0..1 across and down the heap. */
    x: number;
    y: number;
    /** Degrees. */
    angle: number;
    /** Later throws lie on top. */
    layer: number;
}

/** Half the size of the free middle, as a share of the heap: room for the desktop info box (wall count, timer). */
export const HOLE = { x: 0.26, y: 0.3 };

/** A small seeded random generator (mulberry32), so a tile lands in the same place on every update and every screen. */
function random(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Where every discard lands in the heap. Positions depend only on the tile and the hand, so they never move.
 * With `hole`, tiles stay out of the middle, where the table shows the wall count and timer.
 */
export function throwTiles(discards: PerSeat<Tile[]>, firstSeat: Seat, handNumber: number, hole: boolean): ThrownTile[] {
    // The view doesn't say in which order the seats threw, so take turns: first discard of each seat, then the second…
    const order: Tile[] = [];
    const longest = Math.max(...discards.map((tiles) => tiles.length));
    for (let index = 0; index < longest; index++) {
        for (let offset = 0; offset < 4; offset++) {
            const tile = discards[(firstSeat + offset) % 4][index];
            if (tile) order.push(tile);
        }
    }
    return order.map((tile, layer) => {
        const next = random(tile.id * 7919 + handNumber * 104_729);
        let x = next();
        let y = next();
        for (let tries = 0; hole && tries < 12 && Math.abs(x - 0.5) < HOLE.x && Math.abs(y - 0.5) < HOLE.y; tries++) {
            x = next();
            y = next();
        }
        return { tile, x, y, angle: Math.round(next() * 360 - 180), layer: layer + 1 };
    });
}

/** Everyone's discards thrown together in one messy heap (the `heap` discard pile rule). The claimable one stays on top. */
@Component({
    selector: 'app-discard-heap',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [TileComponent],
    host: { role: 'group', '[attr.aria-label]': 'label()' },
    template: `
        @for (thrown of thrownTiles(); track thrown.tile.id) {
            <app-tile
                class="thrown"
                [kind]="thrown.tile.kind"
                size="xs"
                [highlight]="thrown.tile.id === claimableId()"
                [style.left]="'calc(' + thrown.x + ' * (100% - 2.6rem) + 0.3rem)'"
                [style.top]="'calc(' + thrown.y + ' * (100% - 2.6rem) + 0.3rem)'"
                [style.rotate]="thrown.angle + 'deg'"
                [style.z-index]="thrown.tile.id === claimableId() ? 1000 : thrown.layer"
            />
        }
    `,
    styles: `
        :host {
            display: block;
            position: relative;
            min-height: 8rem;
        }
        .thrown {
            position: absolute;
            animation: thrown-in 280ms ease-out;
        }
        @keyframes thrown-in {
            from {
                translate: 0 -0.8rem;
                scale: 1.25;
                opacity: 0;
            }
        }
    `,
})
export class DiscardHeapComponent {
    readonly discards = input.required<PerSeat<Tile[]>>();
    /** Whose discards go down first (the dealer). */
    readonly firstSeat = input<Seat>(0);
    readonly handNumber = input(1);
    readonly claimableId = input<number | null>(null);
    /** Keep the middle free (the desktop table shows its info there). */
    readonly hole = input(false);

    private readonly i18n = inject(I18nService);
    protected readonly label = computed(() => this.i18n.t('game.discardHeap'));
    protected readonly thrownTiles = computed(() => throwTiles(this.discards(), this.firstSeat(), this.handNumber(), this.hole()));
}
