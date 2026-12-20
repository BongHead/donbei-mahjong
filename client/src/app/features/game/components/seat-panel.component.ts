import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { SeatView } from '@common/game/player-view';
import type { Seat } from '@common/game/seat';
import { TranslatePipe } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';
import { TileComponent } from '@app/shared/components/tile.component';
import type { TablePosition } from '../game.store';
import { MeldGroupComponent } from './meld-group.component';

/** An opponent: name, wind, points, face-down tiles and exposed melds. */
@Component({
    selector: 'app-seat-panel',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DecimalPipe, TileComponent, MeldGroupComponent, TranslatePipe],
    host: {
        '[class]': "'seat-panel ' + position()",
        '[class.active]': 'active()',
        '[class.away]': '!seat().connected',
    },
    template: `
        <div class="nameplate">
            <span class="wind" [class.dealer]="isDealer()">{{ windKey() | t }}</span>
            <strong class="name">{{ seat().displayName }}</strong>
            @if (isDealer()) {
                <span class="badge gold">{{ 'game.dealer' | t }}</span>
            }
            @if (seat().ting) {
                <span class="badge ok">{{ 'game.ready' | t }}</span>
            }
            @if (seat().isBot) {
                <span class="badge">{{ 'common.bot' | t }}</span>
            } @else if (!seat().connected) {
                <span class="badge danger">{{ 'game.away' | t }}</span>
            }
            <span class="score" [class.neg]="seat().points < 0" [title]="'points.label' | t">{{ seat().points | number }}</span>
        </div>
        <!-- Phones only: a number instead of a row of face-down tiles. -->
        <span class="hidden-count"><app-tile size="xs" />×{{ seat().concealedCount }}</span>
        <div class="tiles">
            <div class="backs" [attr.aria-label]="seat().concealedCount + ' tiles'">
                @for (back of backs(); track $index) {
                    <app-tile [size]="position() === 'top' ? 'sm' : 'xs'" />
                }
            </div>
            <div class="melds">
                @for (meld of seat().melds; track $index) {
                    <app-meld-group [meld]="meld" />
                }
            </div>
        </div>
    `,
    styles: `
        :host {
            display: flex;
            flex-direction: column;
            gap: 0.35rem;
            padding: 0.5rem;
            border-radius: 0.6rem;
            transition:
                box-shadow 200ms,
                background 200ms;
        }
        :host(.active) {
            background: rgba(245, 197, 66, 0.15);
            box-shadow: 0 0 0 2px var(--gold);
        }
        :host(.away) {
            opacity: 0.6;
        }
        .nameplate {
            display: flex;
            align-items: center;
            gap: 0.4rem;
            color: var(--ivory);
            flex-wrap: wrap;
        }
        .wind {
            display: inline-grid;
            place-items: center;
            min-width: 1.6rem;
            height: 1.6rem;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.15);
            font-size: 0.8rem;
            padding: 0 0.2rem;
        }
        .wind.dealer {
            background: var(--gold);
            color: var(--ink);
        }
        .score {
            margin-left: auto;
            font-weight: 700;
        }
        .score.neg {
            color: #ffb4ab;
        }
        .tiles {
            display: flex;
            gap: 0.5rem;
            align-items: flex-end;
            flex-wrap: wrap;
        }
        .backs {
            display: flex;
        }
        .backs app-tile + app-tile {
            margin-left: -0.35rem;
        }
        .melds {
            display: flex;
            gap: 0.3rem;
            flex-wrap: wrap;
        }
        :host(.left) .tiles,
        :host(.right) .tiles {
            flex-direction: column;
            align-items: flex-start;
        }
        :host(.left) .backs,
        :host(.right) .backs {
            flex-wrap: wrap;
            max-width: 8rem;
            row-gap: 0.15rem;
        }
        :host(.left) .backs app-tile + app-tile,
        :host(.right) .backs app-tile + app-tile {
            margin-left: -0.2rem;
        }
        .hidden-count {
            display: none;
        }
        @media (pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem) {
            :host,
            :host(.active) {
                flex-flow: row wrap;
                align-items: center;
                gap: 0.2rem 0.5rem;
                padding: 0;
                /* The lane around it is highlighted instead. */
                background: none;
                box-shadow: none;
            }
            .nameplate {
                flex-wrap: nowrap;
                gap: 0.3rem;
                font-size: 0.85rem;
                min-width: 0;
            }
            .wind {
                min-width: 1.4rem;
                height: 1.4rem;
                font-size: 0.65rem;
            }
            .name {
                max-width: 6rem;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .nameplate .badge {
                font-size: 0.65rem;
                padding: 0.05rem 0.35rem;
            }
            /* The gold wind already marks the dealer. */
            .nameplate .badge.gold,
            .backs {
                display: none;
            }
            .score {
                margin-left: 0;
            }
            .hidden-count {
                --tile-h-xs: 1rem;
                display: inline-flex;
                align-items: center;
                gap: 0.2rem;
                color: var(--ivory);
                font-size: 0.75rem;
                opacity: 0.85;
            }
            :host .tiles,
            :host(.left) .tiles,
            :host(.right) .tiles {
                flex-flow: row wrap;
                margin-left: auto;
            }
        }
        /* Sideways the lanes are narrow: let the badges go to a second line. */
        @media (pointer: coarse) and (max-height: 32rem) and (orientation: landscape) {
            .nameplate {
                flex-wrap: wrap;
            }
        }
    `,
})
export class SeatPanelComponent {
    readonly seat = input.required<SeatView>();
    readonly seatIndex = input.required<Seat>();
    readonly dealer = input.required<Seat>();
    readonly position = input.required<TablePosition>();
    readonly active = input(false);

    protected readonly isDealer = computed(() => this.seatIndex() === this.dealer());
    /** Seat winds follow the dealer: the dealer is East. */
    protected readonly windKey = computed(() => `game.wind.${(this.seatIndex() - this.dealer() + 4) % 4}` as TranslationKey);
    protected readonly backs = computed(() => Array.from({ length: this.seat().concealedCount }));
}
