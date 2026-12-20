import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { UserPresence } from '@common/social/user';
import { AuthService } from '@app/core/services/auth.service';
import { TranslatePipe } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';
import { LobbyStore } from '@app/features/lobby/lobby.store';
import { FriendsStore } from './friends.store';

const PRESENCE_KEYS: Record<UserPresence, TranslationKey> = {
    online: 'friends.online',
    offline: 'friends.offline',
    inLobby: 'friends.inLobby',
    inGame: 'friends.inGame',
};

/** Side panel: friends with live presence, requests, and adding by username. */
@Component({
    selector: 'app-friends-panel',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [FormsModule, RouterLink, TranslatePipe],
    template: `
        <header>
            <h2>{{ 'friends.title' | t }}</h2>
            <button class="small" (click)="closed.emit()" [attr.aria-label]="'common.close' | t">✕</button>
        </header>
        @if (isGuest()) {
            <p class="guest-note">{{ 'friends.guestOnly' | t }}</p>
            <a routerLink="/profile" (click)="closed.emit()">{{ 'friends.toProfile' | t }}</a>
        } @else {
            <form class="add" (ngSubmit)="add()">
                <input name="username" [(ngModel)]="username" [placeholder]="'friends.addPlaceholder' | t" [attr.aria-label]="'friends.add' | t" />
                <button type="submit">{{ 'friends.send' | t }}</button>
            </form>

            @if (store.incoming().length) {
                <h3>{{ 'friends.incoming' | t }}</h3>
                @for (request of store.incoming(); track request.id) {
                    <div class="row">
                        <span>{{ request.from.displayName }}</span>
                        <span class="buttons">
                            <button class="small primary" (click)="store.accept(request.id)">{{ 'common.accept' | t }}</button>
                            <button class="small" (click)="store.decline(request.id)">{{ 'common.decline' | t }}</button>
                        </span>
                    </div>
                }
            }
            @if (store.outgoing().length) {
                <h3>{{ 'friends.outgoing' | t }}</h3>
                @for (request of store.outgoing(); track request.id) {
                    <div class="row">
                        <span class="muted">{{ request.to.displayName }}</span>
                        <button class="small" (click)="store.decline(request.id)">{{ 'common.cancel' | t }}</button>
                    </div>
                }
            }

            <h3>{{ 'friends.title' | t }}</h3>
            @for (friend of store.friends(); track friend.user.id) {
                <div class="row">
                    <span [class]="'dot ' + friend.presence"></span>
                    <span class="who">
                        <a [routerLink]="['/profile', friend.user.id]">{{ friend.user.displayName }}</a>
                        <small class="muted">{{ presenceKey(friend.presence) | t }}</small>
                    </span>
                    <span class="buttons">
                        @if (friend.lobbyCode) {
                            <button class="small primary" (click)="lobby.join(friend.lobbyCode)">{{ 'friends.joinLobby' | t }}</button>
                        }
                        <button
                            class="small"
                            (click)="store.remove(friend.user.id)"
                            [attr.aria-label]="('common.remove' | t) + ' ' + friend.user.displayName"
                        >
                            ✕
                        </button>
                    </span>
                </div>
            } @empty {
                <p class="muted">{{ 'friends.none' | t }}</p>
            }
        }
    `,
    styles: `
        :host {
            display: block;
            padding: 1rem;
        }
        header {
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        h2 {
            margin: 0;
        }
        h3 {
            margin: 1rem 0 0.4rem;
            font-size: 0.8rem;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            opacity: 0.7;
        }
        .guest-note {
            margin: 1rem 0 0.5rem;
        }
        .add {
            display: flex;
            gap: 0.4rem;
            margin-top: 0.75rem;
        }
        .add input {
            flex: 1;
            min-width: 0;
        }
        .row {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.35rem 0;
        }
        .who {
            display: grid;
            flex: 1;
        }
        .buttons {
            display: flex;
            gap: 0.3rem;
            margin-left: auto;
        }
    `,
})
export class FriendsPanelComponent {
    protected readonly store = inject(FriendsStore);
    protected readonly lobby = inject(LobbyStore);
    protected readonly isGuest = inject(AuthService).isGuest;
    readonly closed = output();
    protected username = '';

    protected presenceKey(presence: UserPresence): TranslationKey {
        return PRESENCE_KEYS[presence];
    }

    protected async add(): Promise<void> {
        if (!this.username.trim()) return;
        if (await this.store.send(this.username.trim())) this.username = '';
    }
}
