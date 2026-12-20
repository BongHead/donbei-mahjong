import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, type OnInit } from '@angular/core';
import { DEFAULT_LOBBY_SETTINGS } from '@common/lobby/lobby-settings';
import { Router } from '@angular/router';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { I18nService, TranslatePipe } from '@app/core/i18n/i18n.service';
import { FriendsStore } from '@app/features/friends/friends.store';
import { LobbySettingsFormComponent } from './lobby-settings-form.component';
import { LobbyStore } from './lobby.store';
import { describeSettings, sameSettings } from './settings-summary';

/** Waiting room: 4 seats (players or bots), ready checks, invitations, and the host's Start button. */
@Component({
    selector: 'app-lobby-room-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DecimalPipe, TranslatePipe, LobbySettingsFormComponent],
    template: `
        @if (lobby(); as lobby) {
            <div class="room">
                <section class="card">
                    <header class="room-header">
                        <div>
                            <h1>{{ lobby.name }}</h1>
                            <span class="muted">{{ summary() }}</span>
                        </div>
                        <div class="code">
                            <span class="muted">{{ 'lobby.code' | t }}</span>
                            <strong data-testid="lobby-code">{{ lobby.code }}</strong>
                            <button class="small" (click)="copyCode(lobby.code)">{{ 'lobby.copy' | t }}</button>
                        </div>
                    </header>

                    <ol class="seats">
                        @for (seat of lobby.seats; track $index) {
                            <li class="seat" [class.empty]="!seat.user" [class.ready]="seat.ready || (seat.user && seat.user.id === lobby.host.id)">
                                @if (seat.user; as user) {
                                    <span class="avatar">{{ seat.isBot ? '🤖' : user.displayName.charAt(0).toUpperCase() }}</span>
                                    <span class="name">
                                        {{ user.displayName }}
                                        @if (user.id === me()?.id) {
                                            <small class="muted">({{ 'common.you' | t }})</small>
                                        }
                                        <small class="points" [class.neg]="(seat.points ?? 0) < 0">{{
                                            'points.amount' | t: { points: (seat.points | number) ?? '' }
                                        }}</small>
                                    </span>
                                    @if (user.id === lobby.host.id) {
                                        <span class="badge gold">{{ 'lobby.host' | t }}</span>
                                    } @else if (seat.isBot) {
                                        <span class="badge">{{ 'common.bot' | t }}</span>
                                    } @else {
                                        <span class="badge" [class.ok]="seat.ready">{{ (seat.ready ? 'lobby.ready' : 'lobby.notReady') | t }}</span>
                                    }
                                    @if (isHost() && user.id !== me()?.id) {
                                        <button class="small" (click)="store.kick(user.id)">
                                            {{ (seat.isBot ? 'lobby.removeBot' : 'lobby.kick') | t }}
                                        </button>
                                    }
                                } @else {
                                    <span class="avatar empty-avatar">?</span>
                                    <span class="name muted">{{ 'lobby.emptySeat' | t }}</span>
                                    @if (isHost()) {
                                        <button class="small" (click)="store.addBot()">{{ 'lobby.addBot' | t }}</button>
                                    }
                                }
                            </li>
                        }
                    </ol>

                    <p class="status" aria-live="polite">{{ statusText() }}</p>
                    <div class="actions">
                        <button (click)="store.leave()">{{ 'common.leave' | t }}</button>
                        @if (isHost()) {
                            <button class="primary" [disabled]="!canStart()" (click)="store.start()">{{ 'lobby.start' | t }}</button>
                        } @else {
                            <button class="primary" (click)="store.setReady(!myReady())">
                                {{ (myReady() ? 'lobby.notReadyButton' : 'lobby.imReady') | t }}
                            </button>
                        }
                    </div>
                </section>

                <div class="side">
                    <section class="card">
                        <h2>{{ 'settings.title' | t }}</h2>
                        <app-lobby-settings-form [(settings)]="draft" [disabled]="!isHost()" />
                        @if (isHost()) {
                            @if (resetsPoints()) {
                                <p class="hint">{{ 'settings.resetsPoints' | t: { points: (draft().startingPoints | number) ?? '' } }}</p>
                            }
                            @if (dirty()) {
                                <div class="settings-actions">
                                    <button (click)="revert()">{{ 'settings.revert' | t }}</button>
                                    <button class="primary" (click)="saveSettings()">{{ 'settings.save' | t }}</button>
                                </div>
                            }
                        } @else {
                            <p class="muted hint">{{ 'settings.hostOnly' | t }}</p>
                        }
                    </section>
                    <section class="card">
                        <h2>{{ 'lobby.inviteFriends' | t }}</h2>
                        @if (me()?.isGuest) {
                            <p class="muted">{{ 'friends.guestOnly' | t }}</p>
                        }
                        @for (friend of invitable(); track friend.user.id) {
                            <div class="friend-row">
                                <span class="dot online"></span>
                                <span>{{ friend.user.displayName }}</span>
                                <button class="small" (click)="store.invite(friend.user.id, friend.user.displayName)">
                                    {{ 'common.invite' | t }}
                                </button>
                            </div>
                        } @empty {
                            @if (!me()?.isGuest) {
                                <p class="muted">{{ 'lobby.noFriendsToInvite' | t }}</p>
                            }
                        }
                    </section>
                </div>
            </div>
        } @else {
            <p class="card">{{ 'common.loading' | t }}</p>
        }
    `,
    styles: `
        .room {
            display: grid;
            grid-template-columns: minmax(0, 2fr) minmax(14rem, 1fr);
            gap: 1.25rem;
            max-width: 64rem;
            margin: 0 auto;
            align-items: start;
        }
        @media (max-width: 52rem) {
            .room {
                grid-template-columns: 1fr;
            }
        }
        .room-header {
            display: flex;
            justify-content: space-between;
            gap: 1rem;
            flex-wrap: wrap;
        }
        h1 {
            margin: 0;
        }
        .code {
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }
        .code strong {
            font-size: 1.4rem;
            letter-spacing: 0.2em;
        }
        .seats {
            list-style: none;
            padding: 0;
            margin: 1.25rem 0;
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
            gap: 0.75rem;
        }
        .seat {
            display: grid;
            grid-template-columns: auto 1fr auto auto;
            align-items: center;
            gap: 0.6rem;
            padding: 0.7rem;
            border-radius: 0.6rem;
            border: 2px solid var(--line);
            background: white;
            transition: border-color 200ms;
        }
        .seat.ready {
            border-color: var(--ok);
        }
        .seat.empty {
            border-style: dashed;
            background: transparent;
        }
        .avatar {
            width: 2.2rem;
            height: 2.2rem;
            border-radius: 50%;
            display: grid;
            place-items: center;
            background: var(--felt);
            color: var(--ivory);
            font-weight: 700;
        }
        .points {
            display: block;
            font-weight: 700;
        }
        .points.neg {
            color: var(--danger);
        }
        .empty-avatar {
            background: var(--line);
        }
        .status {
            font-weight: 600;
        }
        .actions {
            display: flex;
            gap: 0.6rem;
            justify-content: flex-end;
        }
        .side {
            display: grid;
            gap: 1.25rem;
        }
        .settings-actions {
            display: flex;
            gap: 0.5rem;
            justify-content: flex-end;
            margin-top: 0.75rem;
        }
        .hint {
            margin: 0.75rem 0 0;
            font-size: 0.85rem;
        }
        .friend-row {
            display: grid;
            grid-template-columns: auto 1fr auto;
            align-items: center;
            gap: 0.5rem;
            padding: 0.35rem 0;
        }
        @media (pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem) {
            .room,
            .side {
                gap: 0.75rem;
            }
            h1 {
                font-size: 1.5rem;
            }
            .seats {
                margin: 0.75rem 0;
                gap: 0.5rem;
            }
            .seat {
                padding: 0.5rem 0.6rem;
            }
            /* Always in reach, however long the page is. */
            .actions {
                position: sticky;
                bottom: 0;
                padding: 0.5rem 0;
                background: var(--ivory);
            }
            .actions button {
                flex: 1;
            }
        }
    `,
})
export class LobbyRoomPage implements OnInit {
    protected readonly store = inject(LobbyStore);
    private readonly friends = inject(FriendsStore);
    private readonly router = inject(Router);
    private readonly notifications = inject(NotificationService);
    private readonly i18n = inject(I18nService);
    protected readonly me = inject(AuthService).user;

    protected readonly lobby = this.store.current;
    protected readonly isHost = this.store.isHost;
    protected readonly myReady = this.store.myReady;
    protected readonly canStart = this.store.canStart;
    protected readonly statusText = this.store.statusText;
    protected readonly invitable = computed(() => {
        const members = new Set(this.lobby()?.seats.map((seat) => seat.user?.id));
        return this.friends
            .friends()
            .filter((friend) => (friend.presence === 'online' || friend.presence === 'inLobby') && !members.has(friend.user.id));
    });

    /** The saved settings. Only counts as changed when the content changes, not on every lobby update. */
    private readonly savedSettings = computed(() => this.lobby()?.settings ?? DEFAULT_LOBBY_SETTINGS, { equal: sameSettings });
    /** The host's edits, reset whenever the saved settings change. */
    protected readonly draft = linkedSignal(() => structuredClone(this.savedSettings()));
    protected readonly dirty = computed(() => !sameSettings(this.draft(), this.savedSettings()));
    /** A new starting amount restarts everyone's points, so warn the host before saving it. */
    protected readonly resetsPoints = computed(() => this.draft().startingPoints !== this.savedSettings().startingPoints);
    protected readonly summary = computed(() => describeSettings(this.savedSettings(), this.i18n));

    protected async saveSettings(): Promise<void> {
        await this.store.updateSettings(this.draft());
    }

    protected revert(): void {
        this.draft.set(structuredClone(this.savedSettings()));
    }

    async ngOnInit(): Promise<void> {
        const lobby = await this.store.load();
        if (!lobby) await this.router.navigateByUrl('/');
        else if (lobby.gameId) await this.router.navigate(['/game', lobby.gameId]);
    }

    protected copyCode(code: string): void {
        void navigator.clipboard?.writeText(code).then(() => this.notifications.show(this.i18n.t('lobby.copied'), 'success'));
    }
}
