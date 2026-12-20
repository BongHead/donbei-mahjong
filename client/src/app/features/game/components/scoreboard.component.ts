import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PlayerView } from '@common/game/player-view';
import { TranslatePipe } from '@app/core/i18n/i18n.service';

/** Points won and lost per hand, the match totals, and what everyone has now. */
@Component({
    selector: 'app-scoreboard',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DecimalPipe, TranslatePipe],
    template: `
        <table>
            <caption>
                {{
                    'game.scoreboard' | t
                }}
            </caption>
            <thead>
                <tr>
                    <th scope="col">#</th>
                    @for (seat of view().seats; track $index) {
                        <th scope="col" [class.me]="$index === view().mySeat" [title]="seat.displayName">{{ seat.displayName }}</th>
                    }
                </tr>
            </thead>
            <tbody>
                @for (hand of view().history; track hand.handNumber) {
                    <tr>
                        <th scope="row">{{ hand.handNumber }}</th>
                        @for (change of hand.scoreChanges; track $index) {
                            <td [class.neg]="change < 0" [class.win]="winners().get(hand.handNumber)?.has($index)">{{ change || '·' }}</td>
                        }
                    </tr>
                }
            </tbody>
            <tfoot>
                <tr>
                    <th scope="row">Σ</th>
                    @for (seat of view().seats; track $index) {
                        <td [class.neg]="seat.score < 0">{{ seat.score > 0 ? '+' : '' }}{{ seat.score | number }}</td>
                    }
                </tr>
                <tr>
                    <th scope="row">{{ 'points.label' | t }}</th>
                    @for (seat of view().seats; track $index) {
                        <td [class.neg]="seat.points < 0">{{ seat.points | number }}</td>
                    }
                </tr>
            </tfoot>
        </table>
    `,
    styles: `
        table {
            width: 100%;
            /* Equal columns: long names wrap instead of making the table scroll sideways. */
            table-layout: fixed;
            border-collapse: collapse;
            font-size: 0.85rem;
        }
        caption {
            text-align: left;
            font-weight: 700;
            margin-bottom: 0.3rem;
        }
        th,
        td {
            padding: 0.2rem 0.3rem;
            text-align: right;
            border-bottom: 1px solid var(--line);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        thead th {
            font-size: 0.72rem;
            padding-inline: 0.1rem;
            white-space: normal;
            overflow-wrap: anywhere;
            vertical-align: bottom;
        }
        th:first-child {
            width: 3.3rem;
            text-align: left;
        }
        .me {
            text-decoration: underline;
        }
        .neg {
            color: var(--danger);
        }
        .win {
            font-weight: 700;
            color: var(--ok);
        }
        tfoot td {
            font-weight: 700;
        }
    `,
})
export class ScoreboardComponent {
    readonly view = input.required<PlayerView>();
    protected readonly winners = computed(
        () => new Map(this.view().history.map((hand) => [hand.handNumber, new Set<number>(hand.wins.map((win) => win.winner))])),
    );
}
