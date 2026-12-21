import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { PlayerView } from '@common/game/player-view';
import type { Seat } from '@common/game/seat';
import type { LobbyDetail } from '@common/lobby/lobby';
import { TranslatePipe } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';
import { TileComponent } from '@app/shared/components/tile.component';
import { MeldGroupComponent } from './meld-group.component';

/** The hand-over screen (who won, fan, payments, every player's tiles) and the match-over screen, where the lobby can play again. */
@Component({
    selector: 'app-result-dialog',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DecimalPipe, TileComponent, MeldGroupComponent, TranslatePipe],
    template: `
        <div class="backdrop">
            <section class="dialog card" role="dialog" aria-modal="true" aria-labelledby="result-title">
                @if (view().phase === 'matchOver' && view().matchSummary; as summary) {
                    <h2 id="result-title">{{ 'game.over.title' | t }}</h2>
                    <p class="headline">
                        @if (isTie()) {
                            {{ 'game.over.tie' | t }}
                        } @else {
                            {{ 'game.over.winner' | t: { name: summary.players[0].displayName } }}
                        }
                    </p>
                    <ol class="standings">
                        @for (player of summary.players; track player.userId) {
                            <li [class.me]="player.seat === view().mySeat">
                                <span>{{ 'profile.rank' | t: { rank: player.rank } }}</span>
                                <span>{{ player.displayName }}</span>
                                <strong [class.neg]="player.score < 0" [class.pos]="player.score > 0"
                                    >{{ player.score > 0 ? '+' : '' }}{{ player.score | number }}</strong
                                >
                                <span class="balance" [class.neg]="player.points < 0">{{
                                    'points.amount' | t: { points: (player.points | number) ?? '' }
                                }}</span>
                            </li>
                        }
                    </ol>
                    @if (outOfPoints(); as names) {
                        <p class="out">
                            {{ 'game.over.outOfPoints' | t: { names } }}
                            @if (lobby(); as lobby) {
                                {{ 'game.over.startOver' | t: { points: (lobby.settings.startingPoints | number) ?? '' } }}
                            }
                        </p>
                    }
                    @if (lobby()) {
                        <p class="muted" aria-live="polite">{{ lobbyStatus() }}</p>
                    }
                    <div class="actions">
                        <button (click)="leave.emit()">{{ 'game.over.back' | t }}</button>
                        @if (lobby(); as lobby) {
                            @if (isHost()) {
                                <button class="primary" [disabled]="!canStart()" (click)="startAgain.emit()">{{ 'game.over.startAgain' | t }}</button>
                            } @else {
                                <button class="primary" [disabled]="!!lobby.gameId" (click)="readyAgain.emit(!ready())">
                                    {{ (ready() ? 'lobby.notReadyButton' : 'game.over.playAgain') | t }}
                                </button>
                            }
                        }
                    </div>
                }
                @if (result(); as result) {
                    @if (view().phase !== 'matchOver') {
                        <h2 id="result-title">{{ 'game.result.title' | t: { n: result.handNumber } }}</h2>
                    } @else {
                        <h3>{{ 'game.result.title' | t: { n: result.handNumber } }}</h3>
                    }
                    @if (result.outcome === 'draw') {
                        <p class="headline">{{ 'game.result.draw' | t }}</p>
                    }
                    @for (win of result.wins; track win.winner) {
                        <div class="win">
                            <p class="headline">{{ 'game.result.wins' | t: { name: name(win.winner) } }}</p>
                            <p class="muted">
                                @if (win.selfDraw) {
                                    {{ 'game.result.selfDraw' | t }}
                                } @else if (win.robKong) {
                                    {{ 'game.result.robKong' | t: { name: name(win.discarder!) } }}
                                } @else {
                                    {{ 'game.result.discardBy' | t: { name: name(win.discarder!) } }}
                                }
                            </p>
                            <div class="hand">
                                @for (tile of result.revealedHands[win.winner].concealed; track tile.id) {
                                    <app-tile [kind]="tile.kind" size="sm" />
                                }
                                <app-tile class="winning" [kind]="win.winningTile.kind" size="sm" [highlight]="true" />
                                @for (meld of result.revealedHands[win.winner].melds; track $index) {
                                    <app-meld-group [meld]="meld" />
                                }
                            </div>
                            <ul class="fan">
                                @for (item of win.fan; track item.id) {
                                    <li>
                                        <span>{{ item.label }}{{ item.count && item.count > 1 ? ' ×' + item.count : '' }}</span>
                                        <strong>{{ 'game.result.fan' | t: { fan: item.fan } }}</strong>
                                    </li>
                                } @empty {
                                    <li class="muted">{{ 'game.result.noFan' | t }}</li>
                                }
                            </ul>
                            <ul class="payments">
                                @for (payment of win.payments; track payment.from) {
                                    <li>
                                        {{ 'game.result.pays' | t: { from: name(payment.from), points: payment.points } }}
                                        @if (payment.owed) {
                                            <strong>{{ 'game.result.allTheyHad' | t: { owed: payment.owed } }}</strong>&ngsp;
                                        }
                                        <span class="muted"
                                            >({{ 'game.result.fan' | t: { fan: payment.fan }
                                            }}{{ payment.dealerBonus ? ', ' + ('game.result.dealerBonus' | t) : '' }})</span
                                        >
                                    </li>
                                }
                            </ul>
                        </div>
                    }
                    @if (otherSeats().length > 0) {
                        <section class="others" [attr.aria-label]="handsTitle() | t">
                            <h4>{{ handsTitle() | t }}</h4>
                            @for (seat of otherSeats(); track seat) {
                                <div class="other" [class.me]="seat === view().mySeat" [attr.data-seat]="seat">
                                    <span class="who">{{ name(seat) }}</span>
                                    <div class="hand">
                                        @for (tile of result.revealedHands[seat].concealed; track tile.id) {
                                            <app-tile [kind]="tile.kind" size="xs" />
                                        }
                                        @for (meld of result.revealedHands[seat].melds; track $index) {
                                            <app-meld-group [meld]="meld" size="xs" />
                                        }
                                    </div>
                                </div>
                            }
                        </section>
                    }
                    <ol class="changes">
                        @for (change of result.scoreChanges; track $index) {
                            <li [class.me]="$index === view().mySeat">
                                <span>{{ name($index) }}</span>
                                <strong [class.neg]="change < 0" [class.pos]="change > 0">{{ change > 0 ? '+' : '' }}{{ change | number }}</strong>
                                @if (view().phase === 'handOver') {
                                    <span class="balance" [class.neg]="points($index) < 0">{{
                                        'points.amount' | t: { points: (points($index) | number) ?? '' }
                                    }}</span>
                                }
                            </li>
                        }
                    </ol>
                    @if (view().phase === 'handOver') {
                        <div class="actions">
                            @if (secondsLeft() !== null) {
                                <span class="muted">{{ 'game.result.autoNext' | t: { seconds: secondsLeft()! } }}</span>
                            }
                            @if (view().readyForNext[view().mySeat]) {
                                <span>{{ 'game.result.waitingOthers' | t }}</span>
                            } @else {
                                <button class="primary" (click)="next.emit()">{{ 'game.result.nextHand' | t }}</button>
                            }
                        </div>
                    }
                }
            </section>
        </div>
    `,
    styles: `
        .backdrop {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.45);
            display: grid;
            place-items: center;
            z-index: 20;
            animation: fade 200ms ease-out;
        }
        .dialog {
            width: min(40rem, 94vw);
            max-height: 90vh;
            overflow: auto;
        }
        h2 {
            margin-top: 0;
        }
        .headline {
            font-size: 1.4rem;
            font-weight: 700;
            margin: 0.3rem 0;
        }
        .hand {
            display: flex;
            flex-wrap: wrap;
            gap: 2px;
            align-items: flex-end;
            margin: 0.5rem 0;
        }
        .winning {
            margin-left: 0.5rem;
        }
        .others {
            border-top: 1px solid var(--line);
            margin-top: 0.5rem;
            padding-top: 0.25rem;
        }
        .others h4 {
            margin: 0.4rem 0 0.2rem;
        }
        .other .who {
            font-weight: 600;
        }
        .other .hand {
            margin: 0.2rem 0 0.5rem;
        }
        .fan,
        .payments,
        .changes,
        .standings {
            list-style: none;
            padding: 0;
            margin: 0.5rem 0;
            display: grid;
            gap: 0.25rem;
        }
        .fan li {
            display: flex;
            justify-content: space-between;
        }
        .changes li {
            display: grid;
            grid-template-columns: 1fr auto auto;
        }
        .out {
            font-weight: 700;
        }
        .balance {
            min-width: 8rem;
            text-align: right;
            font-variant-numeric: tabular-nums;
        }
        .standings li {
            display: grid;
            grid-template-columns: 5rem 1fr auto auto;
            font-size: 1.1rem;
        }
        .changes {
            border-top: 1px solid var(--line);
            padding-top: 0.5rem;
        }
        .me {
            font-weight: 700;
        }
        .neg {
            color: var(--danger);
        }
        .pos {
            color: var(--ok);
        }
        .actions {
            display: flex;
            gap: 0.75rem;
            justify-content: flex-end;
            align-items: center;
            margin-top: 0.75rem;
        }
        @media (pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem) {
            .backdrop {
                place-items: end stretch;
            }
            .dialog {
                box-sizing: border-box;
                width: 100%;
                max-height: 94dvh;
                border-radius: 0.9rem 0.9rem 0 0;
                padding-bottom: 0;
            }
            h2,
            h3 {
                margin: 0.25rem 0;
                font-size: 1.1rem;
            }
            .headline {
                font-size: 1.2rem;
            }
            .standings li {
                grid-template-columns: 2rem 1fr auto auto;
                gap: 0.5rem;
                font-size: 1rem;
            }
            .balance {
                min-width: 6.5rem;
            }
            /* Always in reach, however long the result is. */
            .actions {
                position: sticky;
                bottom: 0;
                flex-wrap: wrap;
                margin-inline: -1rem;
                padding: 0.6rem 1rem max(0.6rem, env(safe-area-inset-bottom));
                background: var(--ivory);
                box-shadow: 0 -0.3rem 0.6rem rgba(0, 0, 0, 0.08);
            }
            .actions button {
                flex: 1;
            }
        }
        @keyframes fade {
            from {
                opacity: 0;
            }
        }
    `,
})
export class ResultDialogComponent {
    readonly view = input.required<PlayerView>();
    readonly secondsLeft = input<number | null>(null);
    /** The lobby this match belongs to, for playing again. */
    readonly lobby = input<LobbyDetail | null>(null);
    readonly isHost = input(false);
    readonly ready = input(false);
    readonly canStart = input(false);
    readonly lobbyStatus = input('');
    readonly next = output();
    readonly readyAgain = output<boolean>();
    readonly startAgain = output();
    readonly leave = output();

    protected readonly result = computed(() => this.view().lastResult ?? this.view().history[this.view().history.length - 1] ?? null);

    /**
     * Whose hands are shown below the winners: after a win, everyone else in turn order from the (first) winner; after a draw,
     * all four in turn order from the dealer.
     */
    protected readonly otherSeats = computed((): Seat[] => {
        const result = this.result();
        if (!result) return [];
        const winners = new Set<number>(result.wins.map((win) => win.winner));
        const first = result.wins[0]?.winner ?? result.dealer;
        const start = winners.size > 0 ? 1 : 0;
        return [0, 1, 2, 3]
            .slice(start)
            .map((offset) => ((first + offset) % 4) as Seat)
            .filter((seat) => !winners.has(seat));
    });

    protected readonly handsTitle = computed((): TranslationKey =>
        this.result()?.outcome === 'draw' ? 'game.result.allHands' : 'game.result.otherHands',
    );

    /** Several players share first place (e.g. every hand was a draw). */
    protected readonly isTie = computed(() => (this.view().matchSummary?.players.filter((player) => player.rank === 1).length ?? 0) > 1);

    /** Names of the players who ran out of points, which ended the match. Null when nobody did. */
    protected readonly outOfPoints = computed(() => {
        const out = this.view().matchSummary?.players.filter((player) => player.points <= 0) ?? [];
        return out.length ? out.map((player) => player.displayName).join(', ') : null;
    });

    protected points(seat: number): number {
        return this.view().seats[seat as Seat].points;
    }

    protected name(seat: Seat | number): string {
        return this.view().seats[seat as Seat]?.displayName ?? '?';
    }
}
