import { ChangeDetectionStrategy, Component, inject, signal, type OnDestroy, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DEFAULT_LOBBY_SETTINGS, type LobbySettings } from '@common/lobby/lobby-settings';
import type { LobbyListEntry, LobbyVisibility } from '@common/lobby/lobby';
import { LobbyEvents } from '@common/socket-events/lobby-events';
import { ApiService } from '@app/core/services/api.service';
import { AuthService } from '@app/core/services/auth.service';
import { SocketService } from '@app/core/services/socket.service';
import { I18nService, TranslatePipe } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';
import { LobbySettingsFormComponent } from '@app/features/lobby/lobby-settings-form.component';
import { LobbyStore } from '@app/features/lobby/lobby.store';
import { describeSettings } from '@app/features/lobby/settings-summary';
import { Subscription } from 'rxjs';

const VISIBILITY_KEYS: Record<LobbyVisibility, TranslationKey> = { public: 'home.public', friends: 'home.friends', private: 'home.private' };

/** The lobby browser: lobbies to go back to (highlighted), open lobbies, create one, or join with a code. */
@Component({
    selector: 'app-home-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [FormsModule, TranslatePipe, LobbySettingsFormComponent],
    template: `
        <div class="home">
            <section class="card">
                <h2>{{ 'home.lobbies' | t }}</h2>
                @for (lobby of lobbies(); track lobby.id) {
                    <article class="lobby-row" [class.rejoin]="lobby.rejoin">
                        <div>
                            <strong>{{ lobby.name }}</strong>
                            @if (lobby.rejoin) {
                                <span class="rejoin-note">{{ (lobby.status === 'inGame' ? 'home.rejoinGame' : 'home.rejoinLobby') | t }}</span>
                            }
                            <span class="muted">{{ 'home.host' | t: { name: lobby.host.displayName } }}</span>
                            <span class="muted small">{{ summary(lobby.settings) }}</span>
                        </div>
                        <span class="badge">{{ visibilityKey(lobby.visibility) | t }}</span>
                        <span>{{ 'home.players' | t: { count: lobby.playerCount } }}</span>
                        <button class="primary" [disabled]="lobby.status !== 'open' && !lobby.rejoin" (click)="lobbyStore.join(lobby.code)">
                            {{ (lobby.rejoin ? 'home.rejoin' : lobby.status === 'open' ? 'common.join' : 'home.full') | t }}
                        </button>
                    </article>
                } @empty {
                    <p class="muted">{{ 'home.noLobbies' | t }}</p>
                }
            </section>

            <div class="side">
                <section class="card">
                    <h2>{{ 'home.createLobby' | t }}</h2>
                    <form class="stack" (ngSubmit)="create()">
                        <label>
                            {{ 'home.lobbyName' | t }}
                            <input name="name" [(ngModel)]="name" maxlength="40" required />
                        </label>
                        <label>
                            {{ 'home.visibility' | t }}
                            <select name="visibility" [(ngModel)]="visibility">
                                <option value="public">{{ 'home.public' | t }}</option>
                                <option value="friends">{{ 'home.friends' | t }}</option>
                                <option value="private">{{ 'home.private' | t }}</option>
                            </select>
                        </label>
                        <app-lobby-settings-form [(settings)]="settings" />
                        <button class="primary" type="submit">{{ 'common.create' | t }}</button>
                    </form>
                </section>
                <section class="card">
                    <h2>{{ 'home.joinByCode' | t }}</h2>
                    <form class="code-form" (ngSubmit)="join()">
                        <input
                            name="code"
                            [(ngModel)]="code"
                            maxlength="6"
                            [placeholder]="'home.code' | t"
                            class="code-input"
                            [attr.aria-label]="'home.code' | t"
                        />
                        <button type="submit">{{ 'common.join' | t }}</button>
                    </form>
                </section>
            </div>
        </div>
    `,
    styles: `
        .home {
            display: grid;
            grid-template-columns: minmax(0, 2fr) minmax(16rem, 1fr);
            gap: 1.25rem;
            max-width: 70rem;
            margin: 0 auto;
            align-items: start;
        }
        @media (max-width: 52rem) {
            .home {
                grid-template-columns: 1fr;
            }
        }
        .side {
            display: grid;
            gap: 1.25rem;
        }
        .lobby-row {
            display: grid;
            grid-template-columns: 1fr auto auto auto;
            gap: 0.75rem;
            align-items: center;
            padding: 0.7rem 0;
            border-top: 1px solid var(--line);
        }
        .lobby-row.rejoin {
            border: 2px solid var(--gold);
            border-radius: 0.6rem;
            background: rgba(245, 197, 66, 0.18);
            padding: 0.7rem;
            margin-bottom: 0.6rem;
        }
        .rejoin-note {
            font-weight: 600;
            font-size: 0.9rem;
        }
        .lobby-row div {
            display: grid;
        }
        .small {
            font-size: 0.82rem;
        }
        .code-form {
            display: flex;
            gap: 0.5rem;
        }
        .code-input {
            text-transform: uppercase;
            letter-spacing: 0.2em;
            flex: 1;
            min-width: 0;
        }
        @media (pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem) {
            .home,
            .side {
                gap: 0.75rem;
            }
            /* The name gets its own line; the rest sits below it. */
            .lobby-row {
                grid-template-columns: auto 1fr auto;
            }
            .lobby-row div {
                grid-column: 1 / -1;
            }
        }
    `,
})
export class HomePage implements OnInit, OnDestroy {
    private readonly api = inject(ApiService);
    private readonly socket = inject(SocketService);
    private readonly i18n = inject(I18nService);
    protected readonly lobbyStore = inject(LobbyStore);
    private readonly subscription = new Subscription();

    protected readonly lobbies = signal<LobbyListEntry[]>([]);
    protected name = this.i18n.t('home.defaultLobbyName', { name: inject(AuthService).user()?.displayName ?? '' });
    protected visibility: LobbyVisibility = 'public';
    protected readonly settings = signal<LobbySettings>(structuredClone(DEFAULT_LOBBY_SETTINGS));
    protected code = '';

    async ngOnInit(): Promise<void> {
        this.subscription.add(this.socket.on(LobbyEvents.ListChanged).subscribe(() => void this.refresh()));
        this.subscription.add(this.socket.reconnected$.subscribe(() => void this.watch()));
        await this.watch();
    }

    ngOnDestroy(): void {
        this.subscription.unsubscribe();
        void this.socket.request(LobbyEvents.UnwatchList);
    }

    protected summary(settings: LobbySettings): string {
        return describeSettings(settings, this.i18n);
    }

    protected visibilityKey(visibility: LobbyVisibility): TranslationKey {
        return VISIBILITY_KEYS[visibility];
    }

    protected join(): void {
        if (this.code.trim()) void this.lobbyStore.join(this.code.trim());
    }

    protected create(): void {
        if (!this.name.trim()) return;
        void this.lobbyStore.create({
            name: this.name.trim(),
            visibility: this.visibility,
            settings: this.settings(),
        });
    }

    private async watch(): Promise<void> {
        await this.socket.request(LobbyEvents.WatchList);
        await this.refresh();
    }

    private async refresh(): Promise<void> {
        try {
            this.lobbies.set(await this.api.lobbies());
        } catch {
            // Keep the last list.
        }
    }
}
