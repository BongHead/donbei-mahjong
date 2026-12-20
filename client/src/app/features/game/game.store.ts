import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { LegalAction, PlayerAction } from '@common/game/actions';
import type { GameEvent } from '@common/game/game-events';
import type { MeldView } from '@common/game/meld';
import type { PlayerView, SeatView } from '@common/game/player-view';
import type { Seat } from '@common/game/seat';
import { GameSocketEvents } from '@common/socket-events/game-events';
import type { GameViewMessage } from '@common/socket-events/payloads';
import type { TileId } from '@common/tiles/tile';
import { TILE_LABELS } from '@common/tiles/tile-consts';
import { NotificationService } from '@app/core/services/notification.service';
import { SocketService } from '@app/core/services/socket.service';
import { SoundService } from '@app/core/services/sound.service';
import { I18nService } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';
import { Subscription } from 'rxjs';
import { mergeHandOrder, sortedHandOrder } from './hand-order';

/** Where a seat sits on screen, relative to the player: bottom is always "me". */
export type TablePosition = 'bottom' | 'right' | 'top' | 'left';
const POSITIONS: TablePosition[] = ['bottom', 'right', 'top', 'left'];
const LOG_LIMIT = 40;

export interface LogEntry {
    id: number;
    text: string;
}

/** Holds the server's view of one game for this page. Never decides anything itself: it only shows and sends. */
@Injectable()
export class GameStore {
    private readonly socket = inject(SocketService);
    private readonly notifications = inject(NotificationService);
    private readonly sound = inject(SoundService);
    private readonly i18n = inject(I18nService);
    /** Socket listeners for the current game. Replaced when the next match starts on the same page. */
    private subscription = new Subscription();
    private logId = 0;
    private gameId: string | null = null;

    readonly view = signal<PlayerView | null>(null);
    /** Local, display-only order of my concealed tiles. */
    readonly handOrder = signal<TileId[]>([]);
    /** An action was sent and its result hasn't arrived yet. */
    readonly pending = signal(false);
    readonly log = signal<LogEntry[]>([]);
    readonly now = signal(Date.now());

    readonly mySeat = computed(() => this.view()?.mySeat ?? 0);
    readonly legal = computed(() => this.view()?.legalActions ?? []);
    readonly isMyTurn = computed(() => {
        const view = this.view();
        return !!view && view.phase === 'turn' && view.activeSeat === view.mySeat;
    });
    readonly secondsLeft = computed(() => {
        const deadline = this.view()?.deadline;
        return deadline ? Math.max(0, Math.ceil((deadline - this.now()) / 1000)) : null;
    });
    readonly discardable = computed(() => new Set(this.find('discard')?.tileIds ?? []));
    readonly tingTiles = computed(() => new Set(this.find('ting')?.tileIds ?? []));

    constructor() {
        const timer = setInterval(() => this.now.set(Date.now()), 250);
        inject(DestroyRef).onDestroy(() => {
            clearInterval(timer);
            this.goAway();
            this.subscription.unsubscribe();
        });
    }

    /** Shows a game. Called again with a new id when the lobby plays another match from the match-over screen. */
    connect(gameId: string): void {
        this.subscription.unsubscribe();
        this.subscription = new Subscription();
        this.gameId = gameId;
        this.view.set(null);
        this.handOrder.set([]);
        this.pending.set(false);
        this.log.set([]);
        this.subscription.add(
            this.socket.on<GameViewMessage>(GameSocketEvents.View).subscribe((message) => {
                if (message.view.gameId === this.gameId) this.receive(message);
            }),
        );
        this.subscription.add(this.socket.reconnected$.subscribe(() => void this.resync()));
        void this.resync();
    }

    find<T extends LegalAction['type']>(type: T): Extract<LegalAction, { type: T }> | undefined {
        return this.legal().find((action) => action.type === type) as Extract<LegalAction, { type: T }> | undefined;
    }

    seatAt(position: TablePosition): Seat {
        return ((this.mySeat() + POSITIONS.indexOf(position)) % 4) as Seat;
    }

    positionOf(seat: Seat): TablePosition {
        return POSITIONS[(seat - this.mySeat() + 4) % 4];
    }

    seatView(seat: Seat): SeatView | null {
        return this.view()?.seats[seat] ?? null;
    }

    nameOf(seat: Seat): string {
        return this.seatView(seat)?.displayName ?? '?';
    }

    async act(action: PlayerAction): Promise<void> {
        const view = this.view();
        if (!view || this.pending()) return;
        this.pending.set(true);
        const ack = await this.socket.request(GameSocketEvents.Action, { gameId: view.gameId, version: view.version, action });
        if (!ack.ok) {
            this.pending.set(false);
            this.sound.play('error');
            this.notifications.error(ack.error);
            await this.resync();
        }
    }

    async discard(tileId: TileId, asTing = false): Promise<void> {
        if (asTing && this.tingTiles().has(tileId)) return this.act({ type: 'ting', tileId });
        if (this.discardable().has(tileId)) return this.act({ type: 'discard', tileId });
    }

    async readyNext(): Promise<void> {
        if (this.gameId) await this.socket.request(GameSocketEvents.Ready, { gameId: this.gameId });
    }

    sortHand(): void {
        const view = this.view();
        if (view) this.handOrder.set(sortedHandOrder(view.myHand, view.myDrawnTile));
    }

    moveInHand(from: number, to: number): void {
        this.handOrder.update((order) => {
            const next = [...order];
            const [moved] = next.splice(from, 1);
            next.splice(to, 0, moved);
            return next;
        });
    }

    /** Tells the server this player left the table page, so a bot plays for them until they come back. */
    private goAway(): void {
        const view = this.view();
        if (view && view.phase !== 'matchOver') void this.socket.request(GameSocketEvents.Away, { gameId: view.gameId });
    }

    private async resync(): Promise<void> {
        if (!this.gameId) return;
        const ack = await this.socket.request(GameSocketEvents.Resync, { gameId: this.gameId });
        if (!ack.ok) this.notifications.error(ack.error);
    }

    private receive({ view, events }: GameViewMessage): void {
        const previous = this.view();
        if (previous && view.version < previous.version) return;
        this.pending.set(false);
        const newHand = !previous || previous.handNumber !== view.handNumber;
        this.handOrder.set(
            newHand ? sortedHandOrder(view.myHand, view.myDrawnTile) : mergeHandOrder(this.handOrder(), view.myHand, view.myDrawnTile),
        );
        this.view.set(view);
        this.playSounds(events, previous, view);
        for (const event of events) this.addLog(event);
    }

    private playSounds(events: GameEvent[], previous: PlayerView | null, view: PlayerView): void {
        if (events.some((event) => event.type === 'won')) this.sound.play('win');
        else if (events.some((event) => event.type === 'claimed' || event.type === 'declared')) this.sound.play('claim');
        else if (events.some((event) => event.type === 'discarded')) this.sound.play('discard');
        const myTurnNow = view.phase === 'turn' && view.activeSeat === view.mySeat;
        const myTurnBefore = previous?.phase === 'turn' && previous.activeSeat === previous.mySeat;
        if (
            (myTurnNow && !myTurnBefore) ||
            (view.legalActions.some((action) => action.type === 'hu') && !previous?.legalActions.some((a) => a.type === 'hu'))
        ) {
            this.sound.play('turn');
        }
    }

    private addLog(event: GameEvent): void {
        const text = this.describe(event);
        if (!text) return;
        this.log.update((log) => [{ id: this.logId++, text }, ...log].slice(0, LOG_LIMIT));
    }

    private describe(event: GameEvent): string | null {
        const t = (key: TranslationKey, params: Record<string, string | number> = {}) => this.i18n.t(key, params);
        const meld = (view: MeldView) => t(`game.meld.${view.type}` as TranslationKey);
        switch (event.type) {
            case 'handStarted':
                return t('game.event.handStarted', { n: event.handNumber, name: this.nameOf(event.dealer) });
            case 'discarded':
                return t('game.event.discarded', { name: this.nameOf(event.seat), tile: TILE_LABELS[event.tile.kind][this.i18n.language()] });
            case 'claimed':
                return t('game.event.claimed', { name: this.nameOf(event.seat), meld: meld(event.meld) });
            case 'declared':
                return t('game.event.declared', { name: this.nameOf(event.seat), meld: meld(event.meld) });
            case 'tingDeclared':
                return t('game.event.ting', { name: this.nameOf(event.seat) });
            case 'won':
                return event.result.wins.map((win) => t('game.result.wins', { name: this.nameOf(win.winner) })).join(' ');
            case 'drawGame':
                return t('game.result.draw');
            default:
                return null;
        }
    }
}
