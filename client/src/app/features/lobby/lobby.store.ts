import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { LobbyDetail } from '@common/lobby/lobby';
import type { LobbySettingsInput } from '@common/lobby/lobby-settings';
import { GameSocketEvents } from '@common/socket-events/game-events';
import { LobbyEvents } from '@common/socket-events/lobby-events';
import type { CreateLobbyRequest, GameStartedMessage, LobbyInviteMessage } from '@common/socket-events/payloads';
import { ApiService } from '@app/core/services/api.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { SocketService } from '@app/core/services/socket.service';
import { I18nService } from '@app/core/i18n/i18n.service';
import { sameSettings } from './settings-summary';

/** The lobby the player is in, kept up to date by `lobby:state` events. */
@Injectable({ providedIn: 'root' })
export class LobbyStore {
    private readonly api = inject(ApiService);
    private readonly socket = inject(SocketService);
    private readonly router = inject(Router);
    private readonly notifications = inject(NotificationService);
    private readonly i18n = inject(I18nService);
    private readonly auth = inject(AuthService);

    readonly current = signal<LobbyDetail | null>(null);

    readonly isHost = computed(() => !!this.current() && this.current()?.host.id === this.auth.user()?.id);
    readonly myReady = computed(() => this.current()?.seats.find((seat) => seat.user?.id === this.auth.user()?.id)?.ready ?? false);
    private readonly filled = computed(() => this.current()?.seats.filter((seat) => seat.user).length ?? 0);
    private readonly othersReady = computed(() =>
        (this.current()?.seats ?? []).every((seat) => !seat.user || seat.ready || seat.user.id === this.current()?.host.id),
    );
    /** The table is full, everyone else is ready, and no match is running. */
    readonly canStart = computed(() => !this.current()?.gameId && this.filled() === 4 && this.othersReady());
    readonly statusText = computed(() => {
        if (this.filled() < 4) return this.i18n.t('lobby.waitingPlayers', { count: 4 - this.filled() });
        if (!this.othersReady()) return this.i18n.t('lobby.waitingReady');
        return this.i18n.t(this.isHost() ? 'lobby.canStart' : 'lobby.waitingHost');
    });

    constructor() {
        this.socket.on<LobbyDetail>(LobbyEvents.State).subscribe((lobby) => {
            const previous = this.current();
            const changedByHost =
                previous?.id === lobby.id && !sameSettings(previous.settings, lobby.settings) && lobby.host.id !== this.auth.user()?.id;
            if (changedByHost) this.notifications.show(this.i18n.t('lobby.settingsChanged'));
            this.current.set(lobby);
        });
        this.socket.on<{ lobbyName: string }>(LobbyEvents.Kicked).subscribe(({ lobbyName }) => {
            this.current.set(null);
            this.notifications.show(this.i18n.t('lobby.kicked', { name: lobbyName }), 'error');
            void this.router.navigateByUrl('/');
        });
        this.socket.on<GameStartedMessage>(GameSocketEvents.Started).subscribe(({ gameId }) => void this.router.navigate(['/game', gameId]));
        this.socket.on<LobbyInviteMessage>(LobbyEvents.Invited).subscribe((invite) => {
            this.notifications.show(this.i18n.t('lobby.invitedYou', { name: invite.from.displayName, lobby: invite.lobbyName }), 'info', {
                label: this.i18n.t('common.join'),
                run: () => void this.join(invite.lobbyCode),
            });
        });
        this.socket.reconnected$.subscribe(() => void this.load());
    }

    async load(): Promise<LobbyDetail | null> {
        try {
            const { lobby } = await this.api.currentLobby();
            this.current.set(lobby);
        } catch {
            this.current.set(null);
        }
        return this.current();
    }

    async create(request: CreateLobbyRequest): Promise<void> {
        await this.enter(LobbyEvents.Create, request);
    }

    async join(code: string): Promise<void> {
        await this.enter(LobbyEvents.Join, { code });
    }

    async leave(): Promise<void> {
        const ack = await this.socket.request(LobbyEvents.Leave);
        if (!ack.ok) return this.notifications.error(ack.error);
        this.current.set(null);
        await this.router.navigateByUrl('/');
    }

    async setReady(ready: boolean): Promise<void> {
        await this.send(LobbyEvents.Ready, { ready });
    }

    /** Host only. `kick` removes a bot again. */
    async addBot(): Promise<void> {
        await this.send(LobbyEvents.AddBot);
    }

    async kick(userId: string): Promise<void> {
        await this.send(LobbyEvents.Kick, { userId });
    }

    /** Host only. Resolves true when the server accepted the settings. */
    async updateSettings(settings: LobbySettingsInput): Promise<boolean> {
        const ack = await this.socket.request<{ lobby: LobbyDetail }>(LobbyEvents.UpdateSettings, settings);
        if (!ack.ok) {
            this.notifications.error(ack.error);
            return false;
        }
        this.current.set(ack.lobby);
        this.notifications.show(this.i18n.t('settings.saved'), 'success');
        return true;
    }

    async invite(userId: string, name: string): Promise<void> {
        if (await this.send(LobbyEvents.Invite, { userId })) this.notifications.show(this.i18n.t('lobby.invited', { name }), 'success');
    }

    async start(): Promise<void> {
        await this.send(LobbyEvents.Start);
    }

    private async enter(event: string, payload: unknown): Promise<void> {
        const ack = await this.socket.request<{ lobby: LobbyDetail }>(event, payload);
        if (!ack.ok) return this.notifications.error(ack.error);
        this.current.set(ack.lobby);
        // Coming back to a lobby that is playing leads straight to the table.
        await this.router.navigateByUrl(ack.lobby.gameId ? `/game/${ack.lobby.gameId}` : '/lobby');
    }

    private async send(event: string, payload: unknown = {}): Promise<boolean> {
        const ack = await this.socket.request(event, payload);
        if (!ack.ok) this.notifications.error(ack.error);
        return ack.ok;
    }
}
