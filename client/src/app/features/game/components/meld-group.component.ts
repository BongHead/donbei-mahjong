import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { MeldView } from '@common/game/meld';
import { TileComponent } from '@app/shared/components/tile.component';

/**
 * One meld, its tiles side by side (the claimed tile is not turned sideways). An an gang is face up for its owner and
 * all 4 tiles face down for everyone else: the server only sends its tiles to the owner, or to everyone once the hand is over.
 */
@Component({
    selector: 'app-meld-group',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [TileComponent],
    host: { class: 'meld', '[attr.data-type]': 'meld().type' },
    template: `
        @if (faceDown()) {
            @for (back of backs; track $index) {
                <app-tile [size]="size()" />
            }
        } @else {
            @for (tile of meld().tiles; track tile.id) {
                <app-tile [kind]="tile.kind" [size]="size()" />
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
    protected readonly faceDown = computed(() => this.meld().hidden === true || this.meld().tiles.length === 0);
}
