import { CdkDrag, CdkDragPlaceholder, CdkDropList, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { Tile, TileId } from '@common/tiles/tile';
import { TileComponent } from '@app/shared/components/tile.component';

export const HAND_LIST_ID = 'my-hand';
export const DISCARD_ZONE_ID = 'discard-zone';

/**
 * My concealed tiles. Drag to rearrange (display only), drag onto the table or double-click to discard.
 * Which tiles can be discarded comes from the server's legal actions.
 */
@Component({
    selector: 'app-player-hand',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CdkDropList, CdkDrag, CdkDragPlaceholder, TileComponent],
    template: `
        <div
            class="hand"
            cdkDropList
            [id]="listId"
            cdkDropListOrientation="horizontal"
            [cdkDropListConnectedTo]="[discardZoneId]"
            (cdkDropListDropped)="dropped($event)"
        >
            @for (tile of tiles(); track tile.id) {
                <div
                    class="slot"
                    cdkDrag
                    [cdkDragData]="tile.id"
                    [class.drawn]="tile.id === drawnTile()"
                    [class.playable]="playable().has(tile.id)"
                    (dblclick)="discard.emit(tile.id)"
                    [attr.data-tile-id]="tile.id"
                >
                    <app-tile [kind]="tile.kind" size="lg" [dim]="dimmed() && !playable().has(tile.id)" />
                    <div class="placeholder" *cdkDragPlaceholder></div>
                </div>
            }
        </div>
    `,
    styles: `
        .hand {
            display: flex;
            align-items: flex-end;
            gap: 3px;
            min-height: 4.6rem;
            padding: 0.3rem;
        }
        .slot {
            cursor: grab;
            transition: transform 120ms ease;
        }
        .slot.playable:hover {
            transform: translateY(-0.5rem);
        }
        .slot.drawn {
            margin-left: 0.9rem;
        }
        .placeholder {
            width: calc(4.2rem * 50 / 64);
            height: 4.2rem;
            border-radius: 0.35rem;
            border: 2px dashed rgba(255, 255, 255, 0.5);
        }
        .cdk-drag-animating {
            transition: transform 200ms cubic-bezier(0, 0, 0.2, 1);
        }
        .hand.cdk-drop-list-dragging .slot:not(.cdk-drag-placeholder) {
            transition: transform 200ms cubic-bezier(0, 0, 0.2, 1);
        }
    `,
})
export class PlayerHandComponent {
    readonly hand = input.required<Tile[]>();
    readonly order = input.required<TileId[]>();
    readonly drawnTile = input<TileId | null>(null);
    /** Tiles the player may discard now. Others are dimmed while it's the player's turn. */
    readonly playable = input<Set<TileId>>(new Set());
    readonly dimmed = input(false);
    readonly discard = output<TileId>();
    readonly reorder = output<{ from: number; to: number }>();

    protected readonly listId = HAND_LIST_ID;
    protected readonly discardZoneId = DISCARD_ZONE_ID;

    protected readonly tiles = computed(() => {
        const byId = new Map(this.hand().map((tile) => [tile.id, tile]));
        return this.order().flatMap((id) => {
            const tile = byId.get(id);
            return tile ? [tile] : [];
        });
    });

    protected dropped(event: CdkDragDrop<unknown, unknown, TileId>): void {
        if (event.previousContainer === event.container && event.previousIndex !== event.currentIndex) {
            this.reorder.emit({ from: event.previousIndex, to: event.currentIndex });
        }
    }
}
