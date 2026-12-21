import { DecimalPipe } from '@angular/common';
import { CdkDropList, type CdkDrag, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import type { PlayerAction } from '@common/game/actions';
import type { PerSeat, Seat } from '@common/game/seat';
import type { Tile, TileId } from '@common/tiles/tile';
import { I18nService, TranslatePipe } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';
import { ActionBarComponent } from './components/action-bar.component';
import { DiscardHeapComponent } from './components/discard-heap.component';
import { DiscardPondComponent } from './components/discard-pond.component';
import { MeldGroupComponent } from './components/meld-group.component';
import { DISCARD_ZONE_ID, HAND_LIST_ID, PlayerHandComponent } from './components/player-hand.component';
import { ResultDialogComponent } from './components/result-dialog.component';
import { ScoreboardComponent } from './components/scoreboard.component';
import { SeatPanelComponent } from './components/seat-panel.component';
import { TurnLogComponent } from './components/turn-log.component';
import { DeviceService } from '@app/core/services/device.service';
import { LobbyStore } from '@app/features/lobby/lobby.store';
import { GameStore, type TablePosition } from './game.store';

/** The game table. The player always sits at the bottom; the next player (下家) is on the right. */
@Component({
    selector: 'app-game-table-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    providers: [GameStore],
    imports: [
        CdkDropList,
        DecimalPipe,
        TranslatePipe,
        SeatPanelComponent,
        DiscardHeapComponent,
        DiscardPondComponent,
        MeldGroupComponent,
        PlayerHandComponent,
        ActionBarComponent,
        ResultDialogComponent,
        ScoreboardComponent,
        TurnLogComponent,
    ],
    templateUrl: './game-table.page.html',
    styleUrls: ['./game-table.page.scss', './game-table.phone.scss'],
})
export class GameTablePage {
    protected readonly store = inject(GameStore);
    protected readonly lobby = inject(LobbyStore);
    protected readonly device = inject(DeviceService);
    private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private readonly router = inject(Router);
    private readonly i18n = inject(I18nService);
    /** From the route. */
    readonly id = input.required<string>();

    protected readonly view = this.store.view;
    protected readonly opponents: TablePosition[] = ['top', 'left', 'right'];
    protected readonly pondOrder: TablePosition[] = ['top', 'left', 'right', 'bottom'];
    /** Phones list the players in playing order, starting with the next one. */
    protected readonly laneOrder: TablePosition[] = ['right', 'top', 'left', 'bottom'];
    /** With a heap there are no discard rows, so phones only list the other players. */
    protected readonly opponentLanes: TablePosition[] = ['right', 'top', 'left'];
    protected readonly discardZoneId = DISCARD_ZONE_ID;
    protected readonly tingMode = signal(false);
    /** Scores and log: beside the table on desktop, over it on phones (so closed at first). */
    protected readonly sidebarOpen = signal(!this.device.isPhone());

    protected readonly me = computed(() => {
        const view = this.view();
        return view ? view.seats[view.mySeat] : null;
    });
    /** Seat winds follow the dealer: the dealer is East. */
    protected readonly myWindKey = computed(() => {
        const view = this.view();
        return `game.wind.${view ? (view.mySeat - view.dealerSeat + 4) % 4 : 0}` as TranslationKey;
    });
    protected readonly claimableId = computed(() => this.view()?.claimableTile?.tile.id ?? null);
    /** The table throws every discard into one heap instead of rows (a house rule). */
    protected readonly heap = computed(() => this.view()?.rules.discardPile === 'heap');
    protected readonly discardsBySeat = computed(() => (this.view()?.seats.map((seat) => seat.discards) ?? [[], [], [], []]) as PerSeat<Tile[]>);
    protected readonly playable = computed(() => (this.tingMode() ? this.store.tingTiles() : this.store.discardable()));
    protected readonly showResult = computed(() => {
        const phase = this.view()?.phase;
        return phase === 'handOver' || phase === 'matchOver';
    });
    protected readonly statusText = computed(() => {
        const view = this.view();
        if (!view) return '';
        if (view.phase === 'robKongWindow') return this.i18n.t('game.robKong', { name: this.store.nameOf(view.activeSeat) });
        if (view.phase === 'claimWindow') return view.legalActions.length ? this.i18n.t('game.claimTime') : '';
        if (view.phase !== 'turn') return '';
        return this.store.isMyTurn() ? this.i18n.t('game.yourTurn') : this.i18n.t('game.waitingFor', { name: this.store.nameOf(view.activeSeat) });
    });

    /** Only tiles the server allows may be dropped on the table. */
    protected readonly canDropOnTable = (drag: CdkDrag<TileId>): boolean => this.playable().has(drag.data);

    constructor() {
        // The match-over screen offers another match, which needs the lobby (missing after a page reload).
        effect(() => {
            if (this.view()?.phase === 'matchOver' && !untracked(this.lobby.current)) void this.lobby.load();
        });
        effect(() => this.store.connect(this.id()));
        // On a phone the scores cover the table, so get out of the way when the player has to decide something.
        effect(() => {
            if (this.device.isPhone() && this.store.legal().length > 0) this.sidebarOpen.set(false);
        });
        // Late in a hand the lanes don't all fit on a short phone: keep the player whose move it is in view.
        effect(() => {
            if (!this.device.isPhone() || this.view() === null) return;
            requestAnimationFrame(() => this.element.querySelector('.lane.active')?.scrollIntoView({ block: 'nearest' }));
        });
        // Leave "declare ready" mode once it no longer applies.
        effect(() => {
            if (!this.store.find('ting')) this.tingMode.set(false);
        });
    }

    protected seatAt(position: TablePosition): Seat {
        return this.store.seatAt(position);
    }

    protected act(action: PlayerAction): void {
        void this.store.act(action);
    }

    protected discard(tileId: TileId): void {
        void this.store.discard(tileId, this.tingMode());
    }

    protected droppedOnTable(event: CdkDragDrop<unknown, unknown, TileId>): void {
        if (event.previousContainer.id === HAND_LIST_ID) this.discard(event.item.data);
    }

    /**
     * A bot plays on for the player. The lobby stays at the top of their list, so they can come back. When nobody but
     * bots would be left, the lobby closes instead, so the player gets a different warning.
     */
    protected async leaveTable(): Promise<void> {
        const lobby = this.lobby.current() ?? (await this.lobby.load());
        const others = lobby?.seats.some((seat) => seat.user && !seat.isBot && seat.user.id !== this.me()?.userId) ?? false;
        if (confirm(this.i18n.t(others ? 'game.leaveConfirm' : 'game.leaveConfirmLast'))) await this.lobby.leave();
    }

    protected backToLobby(): void {
        void this.router.navigateByUrl('/lobby');
    }
}
