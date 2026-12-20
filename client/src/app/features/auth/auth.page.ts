import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PASSWORD_MIN_LENGTH } from '@common/dto/auth.dto';
import { errorMessage } from '@app/core/services/api.service';
import { AuthService } from '@app/core/services/auth.service';
import { TranslatePipe } from '@app/core/i18n/i18n.service';
import { TileComponent } from '@app/shared/components/tile.component';

/** Sign-in and account creation (`mode` comes from the route data). */
@Component({
    selector: 'app-auth-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [FormsModule, RouterLink, TranslatePipe, TileComponent],
    template: `
        <section class="card auth-card">
            <div class="tiles" aria-hidden="true">
                <app-tile [kind]="31" size="lg" />
                <app-tile [kind]="32" size="lg" />
                <app-tile [kind]="33" size="lg" />
            </div>
            <h1>{{ (mode() === 'login' ? 'auth.signIn' : 'auth.register') | t }}</h1>
            <p class="muted center">{{ 'auth.tagline' | t }}</p>
            <form (ngSubmit)="submit()">
                <label>
                    {{ 'auth.username' | t }}
                    <input
                        name="username"
                        [(ngModel)]="username"
                        required
                        autocomplete="username"
                        [attr.pattern]="mode() === 'register' ? '[A-Za-z0-9_]{3,20}' : null"
                    />
                    @if (mode() === 'register') {
                        <small class="muted">{{ 'auth.usernameHint' | t }}</small>
                    }
                </label>
                @if (mode() === 'register') {
                    <label>
                        {{ 'auth.displayName' | t }}
                        <input name="displayName" [(ngModel)]="displayName" maxlength="24" autocomplete="nickname" />
                    </label>
                }
                <label>
                    {{ 'auth.password' | t }}
                    <input
                        name="password"
                        type="password"
                        [(ngModel)]="password"
                        required
                        [attr.minlength]="mode() === 'register' ? minLength : null"
                        [attr.autocomplete]="mode() === 'login' ? 'current-password' : 'new-password'"
                    />
                    @if (mode() === 'register') {
                        <small class="muted">{{ 'auth.passwordHint' | t }}</small>
                    }
                </label>
                @if (error()) {
                    <p class="error" role="alert">{{ error() }}</p>
                }
                <button class="primary" type="submit" [disabled]="busy()">
                    {{ (mode() === 'login' ? 'auth.signIn' : 'auth.register') | t }}
                </button>
            </form>
            <p class="center switch">
                @if (mode() === 'login') {
                    {{ 'auth.noAccount' | t }} <a routerLink="/register">{{ 'auth.register' | t }}</a>
                } @else {
                    {{ 'auth.haveAccount' | t }} <a routerLink="/login">{{ 'auth.signIn' | t }}</a>
                }
            </p>
            <div class="divider">
                <span>{{ 'auth.or' | t }}</span>
            </div>
            <form class="guest" (ngSubmit)="playAsGuest()">
                <input
                    name="guestName"
                    [(ngModel)]="guestName"
                    maxlength="24"
                    [placeholder]="'auth.guestName' | t"
                    [attr.aria-label]="'auth.guestName' | t"
                />
                <button type="submit" [disabled]="busy()">{{ 'auth.playAsGuest' | t }}</button>
            </form>
            <p class="muted center hint">{{ 'auth.guestHint' | t }}</p>
        </section>
    `,
    styles: `
        .auth-card {
            max-width: 24rem;
            margin: 3rem auto;
        }
        .tiles {
            display: flex;
            gap: 0.4rem;
            justify-content: center;
            margin-bottom: 1rem;
        }
        h1 {
            text-align: center;
            margin: 0;
        }
        .center {
            text-align: center;
        }
        form {
            display: grid;
            gap: 0.9rem;
            margin-top: 1rem;
        }
        .switch {
            margin-bottom: 0;
        }
        .divider {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            margin: 1rem 0;
            opacity: 0.6;
        }
        .divider::before,
        .divider::after {
            content: '';
            flex: 1;
            border-top: 1px solid var(--line);
        }
        .guest {
            display: flex;
            gap: 0.5rem;
            margin: 0;
        }
        .guest input {
            flex: 1;
            min-width: 0;
        }
        .hint {
            font-size: 0.85rem;
            margin-bottom: 0;
        }
    `,
})
export class AuthPage {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);

    readonly mode = input<'login' | 'register'>('login');
    protected readonly minLength = PASSWORD_MIN_LENGTH;
    protected username = '';
    protected password = '';
    protected displayName = '';
    protected guestName = '';
    protected readonly busy = signal(false);
    protected readonly error = signal<string | null>(null);

    protected async submit(): Promise<void> {
        // Buttons stay enabled so Enter always submits; empty fields are checked here instead.
        if (!this.username.trim() || !this.password) return;
        this.busy.set(true);
        this.error.set(null);
        try {
            if (this.mode() === 'login') await this.auth.login({ username: this.username, password: this.password });
            else await this.auth.register({ username: this.username, password: this.password, displayName: this.displayName || undefined });
            await this.router.navigateByUrl('/');
        } catch (error) {
            this.error.set(errorMessage(error));
        } finally {
            this.busy.set(false);
        }
    }

    protected async playAsGuest(): Promise<void> {
        this.busy.set(true);
        this.error.set(null);
        try {
            await this.auth.playAsGuest(this.guestName);
            await this.router.navigateByUrl('/');
        } catch (error) {
            this.error.set(errorMessage(error));
        } finally {
            this.busy.set(false);
        }
    }
}
