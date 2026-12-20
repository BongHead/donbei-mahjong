import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { PlayerView } from '@common/game/player-view';
import type { Seat } from '@common/game/seat';
import { I18nService, TranslatePipe } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';
import { TileComponent } from '@app/shared/components/tile.component';
import type { LogHand, LogMove } from '../game-log';
import { MeldGroupComponent } from './meld-group.component';

/** Every move with its tiles, newest first and grouped by hand. Finished hands fold into a one-line result. */
@Component({
    selector: 'app-turn-log',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DecimalPipe, TileComponent, MeldGroupComponent, TranslatePipe],
    template: `
        <header>
            <h3>{{ 'game.log' | t }}</h3>
            <div class="filter" role="group" [attr.aria-label]="'game.log' | t">
                <button type="button" [attr.aria-pressed]="!keyOnly()" (click)="keyOnly.set(false)">{{ 'game.log.all' | t }}</button>
                <button type="button" [attr.aria-pressed]="keyOnly()" (click)="keyOnly.set(true)">{{ 'game.log.key' | t }}</button>
            </div>
        </header>
        <div class="scroll" tabindex="0" role="region" [attr.aria-label]="'game.log' | t">
            @for (hand of hands(); track hand.number) {
                <section>
                    <button type="button" class="hand" [attr.aria-expanded]="hand.open" (click)="toggle(hand.number)">
                        <span class="chevron" aria-hidden="true">›</span>
                        <strong>{{ 'game.result.title' | t: { n: hand.number } }}</strong>
                        <span class="summary">
                            @for (win of hand.wins; track win.id) {
                                <span class="result"
                                    >{{ name(win.seat) }} <b>+{{ win.points | number }}</b></span
                                >
                            } @empty {
                                {{ hand.outcome === 'draw' ? ('game.log.draw' | t) : ('game.log.deals' | t: { name: name(hand.dealer) }) }}
                            }
                        </span>
                    </button>
                    @if (hand.open) {
                        <ol>
                            @for (move of hand.shown; track move.id) {
                                <li [class]="'move ' + move.type + ' p' + position(move.seat)" [class.mine]="move.seat === view().mySeat">
                                    <span class="wind" [title]="windKey(move.seat, hand.dealer) | t">{{ wind(move.seat, hand.dealer) }}</span>
                                    <span class="name">{{ name(move.seat) }}</span>
                                    @switch (move.type) {
                                        @case ('discard') {
                                            <span class="visually-hidden">{{ 'game.log.discards' | t }}</span>
                                            @if (move.takenBy !== null) {
                                                <span class="note">{{ 'game.log.taken' | t: { name: name(move.takenBy) } }}</span>
                                            }
                                            <app-tile class="end" size="xs" [kind]="move.tile.kind" [dim]="move.takenBy !== null" />
                                        }
                                        @case ('ready') {
                                            <span class="chip end">{{ 'game.ready' | t }}</span>
                                        }
                                        @case ('meld') {
                                            <span class="chip end">{{ meldKey(move) | t }}</span>
                                            <div class="detail">
                                                <app-meld-group [meld]="move.meld" size="xs" />
                                                @if (move.from !== null) {
                                                    <span class="note">{{ 'game.log.from' | t: { name: name(move.from) } }}</span>
                                                }
                                            </div>
                                        }
                                        @case ('win') {
                                            <span class="chip end">{{ 'game.log.hu' | t }}</span>
                                            <div class="detail">
                                                <app-tile size="xs" [kind]="move.tile.kind" [highlight]="true" />
                                                <span class="note">
                                                    @if (move.from === null) {
                                                        {{ 'game.result.selfDraw' | t }}
                                                    } @else {
                                                        {{ 'game.log.from' | t: { name: name(move.from) } }}
                                                    }
                                                </span>
                                                <strong class="points">+{{ move.points | number }}</strong>
                                            </div>
                                        }
                                    }
                                </li>
                            } @empty {
                                <li class="empty">{{ (keyOnly() ? 'game.log.noKeyMoves' : 'game.log.empty') | t }}</li>
                            }
                        </ol>
                    }
                </section>
            } @empty {
                <p class="empty">{{ 'game.log.empty' | t }}</p>
            }
        </div>
    `,
    styles: `
        :host {
            display: flex;
            flex-direction: column;
            min-height: 0;
        }
        header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            margin-bottom: 0.5rem;
        }
        h3 {
            margin: 0;
            font-size: 0.95rem;
        }
        .filter {
            display: flex;
            padding: 2px;
            border-radius: 999px;
            background: var(--line);
        }
        .filter button {
            border: 0;
            border-radius: 999px;
            padding: 0.2rem 0.6rem;
            background: transparent;
            color: inherit;
            font-size: 0.75rem;
            font-weight: 600;
        }
        .filter button[aria-pressed='true'] {
            background: white;
            box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
        }
        .scroll {
            /* Keeps the visually hidden labels inside, so they don't stretch the page. */
            position: relative;
            overflow-y: auto;
            min-height: 0;
            flex: 1;
        }
        .hand {
            position: sticky;
            top: 0;
            z-index: 1;
            display: flex;
            align-items: center;
            gap: 0.4rem;
            width: 100%;
            border: 0;
            border-radius: 0;
            border-bottom: 1px solid var(--line);
            padding: 0.45rem 0.2rem;
            background: var(--ivory);
            color: inherit;
            font-size: 0.82rem;
            text-align: left;
        }
        .chevron {
            font-size: 1.1rem;
            line-height: 1;
            transition: transform 150ms;
        }
        .hand[aria-expanded='true'] .chevron {
            transform: rotate(90deg);
        }
        .summary {
            margin-left: auto;
            display: grid;
            justify-items: end;
            font-weight: 400;
            min-width: 0;
        }
        .result b {
            color: var(--ok);
        }
        ol {
            list-style: none;
            margin: 0;
            padding: 0.35rem 0 0.6rem;
            display: grid;
            gap: 0.2rem;
        }
        .move {
            /* One colour per place at the table, so a player is easy to follow down the list. */
            --seat: #6b5310;
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.25rem 0.45rem;
            padding: 0.15rem 0.4rem;
            border-left: 3px solid var(--seat);
            border-radius: 0.35rem;
            font-size: 0.82rem;
        }
        .move.pright {
            --seat: #1f5fa8;
        }
        .move.ptop {
            --seat: #7c3a86;
        }
        .move.pleft {
            --seat: #a3431c;
        }
        .wind {
            display: inline-grid;
            place-items: center;
            width: 1.3rem;
            height: 1.3rem;
            border-radius: 50%;
            background: var(--seat);
            color: white;
            font-size: 0.7rem;
            font-weight: 700;
            flex: none;
        }
        .name {
            flex: 0 1 auto;
            min-width: 0;
            max-width: 8rem;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .mine .name {
            font-weight: 700;
        }
        .end {
            margin-left: auto;
        }
        .note {
            font-size: 0.75rem;
            opacity: 0.75;
        }
        .chip {
            padding: 0.1rem 0.5rem;
            border-radius: 999px;
            background: var(--seat);
            color: white;
            font-size: 0.72rem;
            font-weight: 700;
        }
        .chip::first-letter {
            text-transform: uppercase;
        }
        .meld,
        .ready {
            background: rgba(31, 111, 74, 0.1);
            padding-block: 0.35rem;
        }
        .win {
            background: rgba(245, 197, 66, 0.35);
            padding-block: 0.4rem;
        }
        .win .chip {
            background: var(--danger);
        }
        .detail {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            flex-basis: 100%;
        }
        .points {
            margin-left: auto;
            color: var(--ok);
            font-size: 1rem;
        }
        .empty {
            margin: 0;
            padding: 0.4rem 0.2rem;
            font-size: 0.82rem;
            opacity: 0.7;
        }
        @media (pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem) {
            .filter button {
                min-height: 2rem;
                padding-inline: 0.9rem;
            }
            .name {
                max-width: 11rem;
            }
        }
        @media (prefers-reduced-motion: no-preference) {
            section:first-child .move:first-child {
                animation: arrive 220ms ease-out;
            }
        }
        @keyframes arrive {
            from {
                opacity: 0;
                transform: translateY(-0.4rem);
            }
        }
    `,
})
export class TurnLogComponent {
    private readonly i18n = inject(I18nService);
    readonly log = input.required<LogHand[]>();
    readonly view = input.required<PlayerView>();

    /** Hide plain discards. */
    protected readonly keyOnly = signal(false);
    /** Hands the player opened or closed. Otherwise only the newest one is open. */
    private readonly toggled = signal<ReadonlyMap<number, boolean>>(new Map());

    protected readonly hands = computed(() =>
        this.log().map((hand, index) => ({
            ...hand,
            open: this.toggled().get(hand.number) ?? index === 0,
            wins: hand.moves.filter((move) => move.type === 'win'),
            shown: this.keyOnly() ? hand.moves.filter((move) => move.type !== 'discard') : hand.moves,
        })),
    );

    protected toggle(hand: number): void {
        const open = this.hands().find(({ number }) => number === hand)?.open ?? false;
        this.toggled.update((toggled) => new Map(toggled).set(hand, !open));
    }

    protected name(seat: Seat): string {
        return this.view().seats[seat].displayName;
    }

    protected position(seat: Seat): string {
        return ['bottom', 'right', 'top', 'left'][(seat - this.view().mySeat + 4) % 4];
    }

    /** Seat winds follow the dealer of that hand. */
    protected windKey(seat: Seat, dealer: Seat): TranslationKey {
        return `game.wind.${(seat - dealer + 4) % 4}` as TranslationKey;
    }

    protected wind(seat: Seat, dealer: Seat): string {
        return this.i18n.t(this.windKey(seat, dealer)).charAt(0);
    }

    protected meldKey(move: LogMove & { type: 'meld' }): TranslationKey {
        return `game.meld.${move.meld.type}` as TranslationKey;
    }
}
