import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { SocketService } from '@app/core/services/socket.service';
import { SoundService } from '@app/core/services/sound.service';
import { I18nService, TranslatePipe } from '@app/core/i18n/i18n.service';
import { FriendsPanelComponent } from '@app/features/friends/friends-panel.component';
import { FriendsStore } from '@app/features/friends/friends.store';
import { LobbyStore } from '@app/features/lobby/lobby.store';

@Component({
    selector: 'app-root',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe, FriendsPanelComponent],
    template: `
        <header class="app-header" [class.in-game]="inGame()" #header>
            <a class="brand" routerLink="/">
                <span class="logo" lang="zh">东北麻将</span>
                <span class="subtitle">Dongbei Mahjong</span>
            </a>
            <!-- Phones only: the rest of the header folds into a menu. On desktop the wrapper has no box of its own. -->
            <button class="ghost menu-button" [attr.aria-expanded]="menuOpen()" (click)="menuOpen.set(!menuOpen())">
                @if (auth.user()) {
                    <span class="conn" [class.on]="socket.connected()"></span>
                }
                <span aria-hidden="true">{{ menuOpen() ? '✕' : '☰' }}</span>
                <span class="visually-hidden">{{ 'common.menu' | t }}</span>
                @if (friends.incoming().length) {
                    <span class="count">{{ friends.incoming().length }}</span>
                }
            </button>
            <div class="menu" [class.open]="menuOpen()" tabindex="-1" (click)="menuOpen.set(false)" (keydown.escape)="menuOpen.set(false)">
                @if (auth.user(); as user) {
                    <nav>
                        <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">{{ 'common.home' | t }}</a>
                        <a routerLink="/profile" routerLinkActive="active">{{ 'common.profile' | t }}</a>
                    </nav>
                }
                <div class="header-tools">
                    @if (auth.user(); as user) {
                        <span class="conn" [class.on]="socket.connected()" [attr.title]="socket.connected() ? 'Connected' : 'Disconnected'"></span>
                        <button class="ghost" (click)="friendsOpen.set(!friendsOpen())">
                            {{ 'common.friends' | t }}
                            @if (friends.incoming().length) {
                                <span class="count">{{ friends.incoming().length }}</span>
                            }
                        </button>
                    }
                    <button class="ghost" (click)="sound.toggleMuted()">{{ (sound.muted() ? 'common.soundOff' : 'common.soundOn') | t }}</button>
                    <button class="ghost" (click)="i18n.toggle()">{{ 'common.language' | t }}</button>
                    @if (auth.user(); as user) {
                        <span class="user">{{ user.displayName }}</span>
                        @if (user.isGuest) {
                            <a class="badge gold" routerLink="/profile">{{ 'common.guest' | t }}</a>
                        }
                        <button class="ghost" (click)="signOut()">{{ 'common.signOut' | t }}</button>
                    }
                </div>
            </div>
        </header>
        <div class="body" [class.with-panel]="friendsOpen() && auth.user()">
            <main>
                <router-outlet />
            </main>
            @if (friendsOpen() && auth.user()) {
                <app-friends-panel class="panel card" (closed)="friendsOpen.set(false)" />
            }
        </div>
        <div class="toasts" aria-live="polite">
            @for (toast of notifications.toasts(); track toast.id) {
                <div class="toast" [class]="'toast ' + toast.kind">
                    <span>{{ toast.message }}</span>
                    @if (toast.action; as action) {
                        <button class="small primary" (click)="action.run(); notifications.dismiss(toast.id)">
                            {{ action.label }}
                        </button>
                    }
                    <button class="small ghost-dark" (click)="notifications.dismiss(toast.id)" [attr.aria-label]="'common.close' | t">✕</button>
                </div>
            }
        </div>
    `,
    styles: `
        :host {
            display: block;
            min-height: 100vh;
        }
        .app-header {
            display: flex;
            align-items: center;
            gap: 1.25rem;
            padding: 0.6rem 1.5rem;
            min-height: 3.5rem;
            box-sizing: border-box;
            background: var(--felt-dark);
            color: var(--ivory);
            flex-wrap: wrap;
        }
        .brand {
            display: flex;
            align-items: baseline;
            gap: 0.6rem;
            color: inherit;
            text-decoration: none;
        }
        .logo {
            font-size: 1.5rem;
            font-weight: 700;
        }
        .subtitle {
            opacity: 0.8;
        }
        .menu {
            display: contents;
        }
        .menu-button {
            display: none;
        }
        nav {
            display: flex;
            gap: 1rem;
        }
        nav a {
            color: var(--ivory);
            text-decoration: none;
            opacity: 0.8;
            padding-bottom: 0.15rem;
        }
        nav a.active {
            opacity: 1;
            border-bottom: 2px solid var(--gold);
        }
        .header-tools {
            margin-left: auto;
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }
        .conn {
            width: 0.6rem;
            height: 0.6rem;
            border-radius: 50%;
            background: var(--danger);
        }
        .conn.on {
            background: #5cd17a;
        }
        .count {
            background: var(--danger);
            color: white;
            border-radius: 1rem;
            padding: 0 0.4rem;
            font-size: 0.75rem;
            margin-left: 0.2rem;
        }
        .user {
            font-weight: 600;
        }
        a.badge {
            text-decoration: none;
        }
        .body {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
        }
        .body.with-panel {
            grid-template-columns: minmax(0, 1fr) 18rem;
        }
        main {
            padding: 1.5rem;
            min-width: 0;
        }
        .panel {
            border-radius: 0;
            min-height: calc(100vh - var(--header-h, 3.5rem));
        }
        @media (max-width: 52rem) {
            .body.with-panel {
                grid-template-columns: 1fr;
            }
            .panel {
                min-height: 0;
            }
        }
        .toasts {
            position: fixed;
            right: 1rem;
            bottom: 1rem;
            display: grid;
            gap: 0.5rem;
            z-index: 50;
            max-width: min(24rem, 90vw);
        }
        .toast {
            display: flex;
            align-items: center;
            gap: 0.6rem;
            padding: 0.7rem 0.9rem;
            border-radius: 0.6rem;
            background: var(--ivory);
            box-shadow: 0 0.4rem 1rem rgba(0, 0, 0, 0.3);
            border-left: 0.3rem solid var(--felt);
            animation: slide-in 200ms ease-out;
        }
        .toast span {
            flex: 1;
        }
        .toast.error {
            border-left-color: var(--danger);
        }
        .toast.success {
            border-left-color: var(--ok);
        }
        @keyframes slide-in {
            from {
                transform: translateX(1rem);
                opacity: 0;
            }
        }
        @media (pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem) {
            .app-header {
                position: relative;
                z-index: 25;
                flex-wrap: nowrap;
                min-height: 2.75rem;
                padding: 0.2rem max(0.75rem, env(safe-area-inset-right)) 0.2rem max(0.75rem, env(safe-area-inset-left));
            }
            .logo {
                font-size: 1.25rem;
            }
            .subtitle {
                display: none;
            }
            .menu-button {
                display: inline-flex;
                align-items: center;
                gap: 0.5rem;
                margin-left: auto;
                min-width: 2.75rem;
                justify-content: center;
            }
            .menu {
                display: none;
            }
            .menu.open {
                display: grid;
                gap: 0.75rem;
                position: absolute;
                inset: 100% 0 auto;
                padding: 0.75rem;
                background: var(--felt-dark);
                box-shadow: 0 0.6rem 1rem rgba(0, 0, 0, 0.35);
            }
            .menu nav,
            .menu .header-tools {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 0.5rem;
                margin: 0;
            }
            .menu nav a {
                display: grid;
                place-items: center;
                min-height: 2.75rem;
                border: 1px solid rgba(255, 255, 255, 0.3);
                border-radius: 0.45rem;
                opacity: 1;
                padding: 0;
            }
            .menu nav a.active {
                border-color: var(--gold);
            }
            .menu .conn {
                display: none;
            }
            .menu .user {
                align-self: center;
            }
            .menu .badge {
                justify-self: end;
                align-self: center;
            }
            main {
                padding: 0.75rem max(0.75rem, env(safe-area-inset-right)) max(0.75rem, env(safe-area-inset-bottom))
                    max(0.75rem, env(safe-area-inset-left));
            }
            /* Over the page instead of far below it. */
            .panel {
                position: fixed;
                inset: var(--header-h, 2.75rem) 0 0;
                z-index: 24;
                overflow: auto;
            }
            /* At the top, so they never cover the tiles. */
            .toasts {
                inset: calc(var(--header-h, 2.75rem) + 0.5rem) 0.75rem auto;
                max-width: none;
            }
        }
        /* Sideways there is no height to spare: the table has its own Leave and Scores buttons. */
        @media (pointer: coarse) and (max-height: 32rem) and (orientation: landscape) {
            .app-header.in-game {
                display: none;
            }
        }
    `,
})
export class App {
    protected readonly auth = inject(AuthService);
    protected readonly socket = inject(SocketService);
    protected readonly sound = inject(SoundService);
    protected readonly i18n = inject(I18nService);
    protected readonly notifications = inject(NotificationService);
    protected readonly friends = inject(FriendsStore);
    protected readonly friendsOpen = signal(false);
    /** Phones only. */
    protected readonly menuOpen = signal(false);
    private readonly router = inject(Router);
    protected readonly inGame = toSignal(
        this.router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => event.urlAfterRedirects.startsWith('/game/')),
        ),
        { initialValue: false },
    );

    protected signOut(): void {
        // A guest has no password, so signing out loses the account.
        if (this.auth.isGuest() && !window.confirm(this.i18n.t('auth.guestSignOut'))) return;
        void this.auth.logout();
    }

    private readonly header = viewChild.required<ElementRef<HTMLElement>>('header');

    constructor() {
        // Created here so their socket listeners (invites, game start, kicks) run on every page.
        inject(LobbyStore);

        // The header wraps onto more lines on narrow screens. Publish its real height as --header-h
        // so full-height pages (the game table) fit exactly below it.
        const destroyRef = inject(DestroyRef);
        afterNextRender(() => {
            const element = this.header().nativeElement;
            const update = () => document.documentElement.style.setProperty('--header-h', `${element.offsetHeight}px`);
            const observer = new ResizeObserver(update);
            observer.observe(element);
            update();
            destroyRef.onDestroy(() => observer.disconnect());
        });
    }
}
