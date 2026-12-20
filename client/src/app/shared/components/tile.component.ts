import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { TileKind } from '@common/tiles/tile';
import { TILE_LABELS } from '@common/tiles/tile-consts';

/** Folder (under client/public) holding one image per tile kind, named by `TILE_LABELS[kind].asset`. Relative, so it works under any base path. */
export const TILE_IMAGE_DIR = 'tiles';

/** One mahjong tile, face up (`kind` set) or face down (`kind` null). */
@Component({
    selector: 'app-tile',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        class: 'tile',
        '[class.back]': 'kind() === null',
        '[class.xs]': "size() === 'xs'",
        '[class.sm]': "size() === 'sm'",
        '[class.lg]': "size() === 'lg'",
        '[class.rotated]': 'rotated()',
        '[class.highlight]': 'highlight()',
        '[class.dim]': 'dim()',
        '[attr.title]': 'label()',
    },
    template: `
        @if (src(); as src) {
            <img class="face" [src]="src" [alt]="label()" draggable="false" />
        } @else {
            <span class="visually-hidden">{{ label() }}</span>
        }
    `,
    styleUrl: './tile.component.scss',
})
export class TileComponent {
    readonly kind = input<TileKind | null>(null);
    readonly size = input<'xs' | 'sm' | 'md' | 'lg'>('md');
    readonly rotated = input(false);
    readonly highlight = input(false);
    readonly dim = input(false);

    protected readonly label = computed(() => {
        const kind = this.kind();
        return kind === null ? 'Face-down tile' : (TILE_LABELS[kind]?.en ?? '?');
    });

    protected readonly src = computed(() => {
        const kind = this.kind();
        const asset = kind === null ? undefined : TILE_LABELS[kind]?.asset;
        return asset ? `${TILE_IMAGE_DIR}/${asset}.png` : null;
    });
}
