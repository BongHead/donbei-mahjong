import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { MeldView } from '@common/game/meld';
import { TileComponent } from '@app/shared/components/tile.component';

/** One exposed meld. The claimed tile is turned sideways; a hidden an gang shows 4 backs. */
@Component({
    selector: 'app-meld-group',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [TileComponent],
    host: { class: 'meld', '[attr.data-type]': 'meld().type' },
    template: `
        @if (meld().hidden) {
            @for (back of backs; track $index) {
                <app-tile [size]="size()" />
            }
        } @else {
            @for (tile of meld().tiles; track tile.id; let index = $index) {
                <app-tile
                    [kind]="meld().type === 'anGang' && (index === 0 || index === 3) ? null : tile.kind"
                    [size]="size()"
                    [rotated]="tile.id === meld().claimedTileId"
                />
            }
        }
    `,
    styles: `
        :host {
            display: inline-flex;
            align-items: flex-end;
            gap: 1px;
            padding: 0.15rem;
            border-radius: 0.3rem;
            background: rgba(0, 0, 0, 0.12);
        }
    `,
})
export class MeldGroupComponent {
    readonly meld = input.required<MeldView>();
    readonly size = input<'xs' | 'sm' | 'md'>('sm');
    protected readonly backs = [0, 1, 2, 3];
}
