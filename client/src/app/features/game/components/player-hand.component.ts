import { CdkDrag, CdkDragPlaceholder, CdkDropList, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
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
            [class.few]="tiles().length <= 8"
            cdkDropList
            [id]="listId"
            [cdkDropListOrientation]="phone() ? 'mixed' : 'horizontal'"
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
                    [class.chosen]="chosen() === tile.id"
                    (dblclick)="doubleClicked(tile.id)"
                    [attr.tabindex]="touch() ? 0 : null"
                    (click)="tapped(tile.id)"
                    (keydown.enter)="tapped(tile.id)"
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
        .slot.chosen,
        .slot.chosen:hover {
            transform: translateY(-0.6rem);
            border-radius: 0.35rem;
            box-shadow: 0 0 0 0.2rem var(--gold);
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
        /* Touch screens keep "hovering" over the last tile that was tapped. */
        @media (pointer: coarse) {
            .slot.playable:not(.chosen):hover {
                transform: none;
            }
        }
        @media (pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem) {
            .hand {
                display: grid;
                grid-template-columns: repeat(7, auto);
                justify-content: center;
                gap: 4px;
                min-height: 0;
                padding: 0.4rem 0 0;
            }
            /* After a few melds the rest fits in one row. */
            .hand.few {
                --tile-h-lg: min(4.2rem, ((100vw - 1rem) / 8 - 4px) * 64 / 50);
                grid-template-columns: repeat(8, auto);
            }
            .slot {
                line-height: 0;
            }
            /* No room for a gap next to the drawn tile, so it is underlined. */
            .slot.drawn {
                margin-left: 0;
                border-radius: 0.35rem;
                box-shadow: 0 0.2rem 0 0.1rem var(--gold);
            }
            .slot.chosen,
            .slot.chosen:hover {
                transform: translateY(-0.4rem);
                box-shadow: 0 0 0 0.2rem var(--gold);
            }
            .placeholder {
                box-sizing: border-box;
                width: calc(var(--tile-h-lg) * 50 / 64);
                height: var(--tile-h-lg);
            }
        }
        @media (pointer: coarse) and (max-height: 32rem) and (orientation: landscape) {
            .hand,
            .hand.few {
                --tile-h-lg: inherit;
                grid-template-columns: repeat(14, auto);
            }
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
    /** Choose a tile with one tap and discard it with another, instead of double-clicking. */
    readonly touch = input(false);
    /** The hand is laid out in rows. */
    readonly phone = input(false);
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

    private readonly tappedTile = signal<TileId | null>(null);
    /** The tile that the next tap discards. Forgotten once it can't be discarded any more. */
    protected readonly chosen = computed(() => {
        const tile = this.tappedTile();
        return tile !== null && this.playable().has(tile) ? tile : null;
    });

    protected tapped(tile: TileId): void {
        if (!this.touch()) return;
        if (this.chosen() === tile) {
            this.tappedTile.set(null);
            this.discard.emit(tile);
        } else {
            this.tappedTile.set(this.playable().has(tile) ? tile : null);
        }
    }

    protected doubleClicked(tile: TileId): void {
        // On touch screens the two taps already did it.
        if (!this.touch()) this.discard.emit(tile);
    }

    protected dropped(event: CdkDragDrop<unknown, unknown, TileId>): void {
        if (event.previousContainer === event.container && event.previousIndex !== event.currentIndex) {
            this.reorder.emit({ from: event.previousIndex, to: event.currentIndex });
        }
    }
}
