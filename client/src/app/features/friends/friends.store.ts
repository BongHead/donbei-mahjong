import { effect, inject, Injectable, signal } from '@angular/core';
import type { FriendEntry, FriendRequest } from '@common/social/friends';
import { PresenceEvents } from '@common/socket-events/presence-events';
import type { PresenceUpdateMessage } from '@common/socket-events/payloads';
import { ApiService, errorMessage } from '@app/core/services/api.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { SocketService } from '@app/core/services/socket.service';
import { I18nService } from '@app/core/i18n/i18n.service';

/** Friends, requests and their live presence. */
@Injectable({ providedIn: 'root' })
export class FriendsStore {
    private readonly api = inject(ApiService);
    private readonly auth = inject(AuthService);
    private readonly notifications = inject(NotificationService);
    private readonly i18n = inject(I18nService);

    readonly friends = signal<FriendEntry[]>([]);
    readonly incoming = signal<FriendRequest[]>([]);
    readonly outgoing = signal<FriendRequest[]>([]);

    constructor() {
        const socket = inject(SocketService);
        effect(() => {
            if (this.auth.user()) void this.load();
            else {
                this.friends.set([]);
                this.incoming.set([]);
                this.outgoing.set([]);
            }
        });
        socket.on<PresenceUpdateMessage>(PresenceEvents.FriendUpdate).subscribe((update) => {
            this.friends.update((friends) =>
                friends.map((entry) =>
                    entry.user.id === update.userId ? { ...entry, presence: update.presence, lobbyCode: update.lobbyCode } : entry,
                ),
            );
        });
        socket.on<FriendRequest>(PresenceEvents.FriendRequest).subscribe((request) => {
            this.incoming.update((requests) => [...requests.filter((existing) => existing.id !== request.id), request]);
            this.notifications.show(this.i18n.t('friends.newRequest', { name: request.from.displayName }), 'info', {
                label: this.i18n.t('common.accept'),
                run: () => void this.accept(request.id),
            });
        });
        socket.on(PresenceEvents.FriendsChanged).subscribe(() => void this.load());
        socket.reconnected$.subscribe(() => void this.load());
    }

    async load(): Promise<void> {
        try {
            const [friends, requests] = await Promise.all([this.api.friends(), this.api.friendRequests()]);
            this.friends.set(friends.friends);
            this.incoming.set(requests.incoming);
            this.outgoing.set(requests.outgoing);
        } catch {
            // Shown as an empty list; the next event or reconnect reloads it.
        }
    }

    async send(username: string): Promise<boolean> {
        try {
            const request = await this.api.sendFriendRequest(username);
            this.notifications.show(this.i18n.t('friends.requestSent', { name: request.to.displayName }), 'success');
            await this.load();
            return true;
        } catch (error) {
            this.notifications.error(errorMessage(error));
            return false;
        }
    }

    async accept(id: string): Promise<void> {
        await this.run(() => this.api.acceptFriendRequest(id));
    }

    async decline(id: string): Promise<void> {
        await this.run(() => this.api.declineFriendRequest(id));
    }

    async remove(userId: string): Promise<void> {
        await this.run(() => this.api.removeFriend(userId));
    }

    private async run(call: () => Promise<unknown>): Promise<void> {
        try {
            await call();
        } catch (error) {
            this.notifications.error(errorMessage(error));
        }
        await this.load();
    }
}
