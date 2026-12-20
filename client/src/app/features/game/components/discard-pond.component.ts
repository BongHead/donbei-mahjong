import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { Tile } from '@common/tiles/tile';
import { TileComponent } from '@app/shared/components/tile.component';

/** The tiles a seat has discarded. The one that can be claimed right now is highlighted. */
@Component({
    selector: 'app-discard-pond',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [TileComponent],
    template: `
        @for (tile of tiles(); track tile.id; let last = $last) {
            <app-tile [kind]="tile.kind" size="xs" [highlight]="tile.id === claimableId()" [class.fresh]="last" />
        }
    `,
    styles: `
        :host {
            display: flex;
            flex-wrap: wrap;
            gap: 2px;
            align-content: flex-start;
            min-height: 2rem;
        }
        .fresh {
            animation: drop-in 260ms ease-out;
        }
        @keyframes drop-in {
            from {
                transform: translateY(-0.6rem) scale(1.15);
                opacity: 0;
            }
            to {
                transform: none;
                opacity: 1;
            }
        }
    `,
})
export class DiscardPondComponent {
    readonly tiles = input.required<Tile[]>();
    readonly claimableId = input<number | null>(null);
}
