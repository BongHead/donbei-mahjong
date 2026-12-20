import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { MatchHistoryEntry } from '@common/dto/api.dto';
import type { UserProfile } from '@common/social/user';
import { ApiService, errorMessage } from '@app/core/services/api.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { I18nService, TranslatePipe } from '@app/core/i18n/i18n.service';

/** A player's statistics and recent matches. */
@Component({
    selector: 'app-profile-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, FormsModule, TranslatePipe],
    template: `
        @if (profile(); as profile) {
            <div class="profile">
                @if (profile.isGuest && profile.id === auth.user()?.id) {
                    <section class="card upgrade">
                        <h2>{{ 'profile.upgradeTitle' | t }}</h2>
                        <p>{{ 'profile.upgradeText' | t }}</p>
                        <form class="stack" (ngSubmit)="upgrade()">
                            <label>
                                {{ 'auth.username' | t }}
                                <input name="username" [(ngModel)]="username" autocomplete="username" required />
                                <small class="muted">{{ 'auth.usernameHint' | t }}</small>
                            </label>
                            <label>
                                {{ 'auth.displayName' | t }}
                                <input name="displayName" [(ngModel)]="displayName" maxlength="24" [placeholder]="profile.displayName" />
                            </label>
                            <label>
                                {{ 'auth.password' | t }}
                                <input name="password" type="password" [(ngModel)]="password" autocomplete="new-password" required />
                                <small class="muted">{{ 'auth.passwordHint' | t }}</small>
                            </label>
                            @if (error()) {
                                <p class="error" role="alert">{{ error() }}</p>
                            }
                            <button class="primary" type="submit" [disabled]="busy()">{{ 'auth.register' | t }}</button>
                        </form>
                    </section>
                }
                <section class="card">
                    <h1>{{ profile.displayName }}</h1>
                    <p class="muted">
                        &#64;{{ profile.username }} · {{ 'profile.memberSince' | t: { date: (profile.createdAt | date: 'mediumDate') ?? '' } }}
                    </p>
                    <h2>{{ 'profile.stats' | t }}</h2>
                    <dl class="stats">
                        <div>
                            <dt>{{ 'profile.matchesPlayed' | t }}</dt>
                            <dd>{{ profile.stats.matchesPlayed }}</dd>
                        </div>
                        <div>
                            <dt>{{ 'profile.matchesWon' | t }}</dt>
                            <dd>{{ profile.stats.matchesWon }}</dd>
                        </div>
                        <div>
                            <dt>{{ 'profile.handsWon' | t }}</dt>
                            <dd>{{ profile.stats.handsWon }}</dd>
                        </div>
                        <div>
                            <dt>{{ 'profile.totalPoints' | t }}</dt>
                            <dd [class.neg]="profile.stats.totalPoints < 0">{{ profile.stats.totalPoints }}</dd>
                        </div>
                    </dl>
                </section>
                <section class="card">
                    <h2>{{ 'profile.history' | t }}</h2>
                    @for (match of history(); track match.gameId) {
                        <article class="match">
                            <header>
                                <span>{{ match.endedAt | date: 'medium' }}</span>
                                <span class="muted">{{ 'profile.hands' | t: { count: match.handsPlayed } }}</span>
                            </header>
                            <ol>
                                @for (player of match.players; track player.userId) {
                                    <li [class.me]="player.userId === profile.id">
                                        <span>{{ 'profile.rank' | t: { rank: player.rank } }}</span>
                                        <span>{{ player.displayName }}</span>
                                        <strong [class.neg]="player.score < 0">{{ player.score > 0 ? '+' : '' }}{{ player.score }}</strong>
                                    </li>
                                }
                            </ol>
                        </article>
                    } @empty {
                        <p class="muted">{{ 'profile.noHistory' | t }}</p>
                    }
                </section>
            </div>
        } @else {
            <p class="card">{{ 'common.loading' | t }}</p>
        }
    `,
    styles: `
        .profile {
            display: grid;
            gap: 1.25rem;
            max-width: 48rem;
            margin: 0 auto;
        }
        h1 {
            margin: 0;
        }
        .stats {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
            gap: 0.75rem;
            margin: 0;
        }
        .stats div {
            background: white;
            border-radius: 0.5rem;
            padding: 0.75rem;
            border: 1px solid var(--line);
        }
        dt {
            font-size: 0.8rem;
            opacity: 0.7;
        }
        dd {
            margin: 0.2rem 0 0;
            font-size: 1.6rem;
            font-weight: 700;
        }
        .match {
            border-top: 1px solid var(--line);
            padding: 0.6rem 0;
        }
        .match header {
            display: flex;
            justify-content: space-between;
        }
        .match ol {
            list-style: none;
            padding: 0;
            margin: 0.4rem 0 0;
            display: grid;
            gap: 0.2rem;
        }
        .match li {
            display: grid;
            grid-template-columns: 4.5rem 1fr auto;
        }
        .match li.me {
            font-weight: 700;
        }
        .neg {
            color: var(--danger);
        }
        .upgrade {
            border: 2px solid var(--gold);
        }
    `,
})
export class ProfilePage {
    private readonly api = inject(ApiService);
    protected readonly auth = inject(AuthService);
    private readonly notifications = inject(NotificationService);
    private readonly i18n = inject(I18nService);
    /** From the route; defaults to the signed-in player. */
    readonly id = input<string | undefined>(undefined);

    protected readonly userId = computed(() => this.id() ?? this.auth.user()?.id ?? null);
    protected readonly profile = signal<UserProfile | null>(null);
    protected readonly history = signal<MatchHistoryEntry[]>([]);
    protected readonly busy = signal(false);
    protected readonly error = signal<string | null>(null);
    protected username = '';
    protected password = '';
    protected displayName = '';

    constructor() {
        effect(() => {
            const userId = this.userId();
            if (userId) void this.load(userId);
        });
    }

    /** Turns this guest into a regular account. */
    protected async upgrade(): Promise<void> {
        if (!this.username.trim() || !this.password) return;
        this.busy.set(true);
        this.error.set(null);
        try {
            await this.auth.upgrade({ username: this.username.trim(), password: this.password, displayName: this.displayName.trim() || undefined });
            this.notifications.show(this.i18n.t('profile.upgraded', { name: this.auth.user()?.displayName ?? '' }), 'success');
            this.password = '';
            const userId = this.userId();
            if (userId) await this.load(userId);
        } catch (error) {
            this.error.set(errorMessage(error));
        } finally {
            this.busy.set(false);
        }
    }

    private async load(userId: string): Promise<void> {
        try {
            const [profile, history] = await Promise.all([this.api.profile(userId), this.api.matchHistory(userId)]);
            this.profile.set(profile);
            this.history.set(history);
        } catch {
            this.profile.set(null);
        }
    }
}
