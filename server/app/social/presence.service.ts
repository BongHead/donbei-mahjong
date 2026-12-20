import type { UserPresence } from '@common/social/user.js';
import { PresenceEvents } from '@common/socket-events/presence-events.js';
import type { PresenceUpdateMessage } from '@common/socket-events/payloads.js';
import { GameManager } from '@app/game/game-manager.service.js';
import { LobbyService } from '@app/lobby/lobby.service.js';
import { FRIEND_REPOSITORY, type FriendRepository } from '@app/persistence/repositories.js';
import { AppEvents } from '@app/realtime/app-events.js';
import { RealtimeService } from '@app/realtime/realtime.service.js';
import { inBackground } from '@app/shared/background.js';
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Subscription } from 'rxjs';

/** Works out each user's presence and tells their friends when it changes. */
@Injectable()
export class PresenceService implements OnModuleInit, OnModuleDestroy {
    private subscription: Subscription | null = null;

    constructor(
        private readonly realtime: RealtimeService,
        private readonly events: AppEvents,
        private readonly lobbies: LobbyService,
        private readonly games: GameManager,
        @Inject(FRIEND_REPOSITORY) private readonly friends: FriendRepository,
    ) {}

    onModuleInit(): void {
        this.subscription = this.events.events$.subscribe((event) => {
            if (event.type === 'userConnected' || event.type === 'userDisconnected' || event.type === 'statusChanged') {
                inBackground('tell friends about a status change', this.notifyFriends(event.userId));
            }
        });
    }

    onModuleDestroy(): void {
        this.subscription?.unsubscribe();
    }

    presenceOf(userId: string): UserPresence {
        if (!this.realtime.isOnline(userId)) return this.games.gameIdFor(userId) ? 'inGame' : 'offline';
        if (this.games.gameIdFor(userId)) return 'inGame';
        if (this.lobbies.lobbyOf(userId)) return 'inLobby';
        return 'online';
    }

    /** The code of the lobby the user is in, if friends may join it (not private, not playing). */
    joinableLobbyCode(userId: string): string | null {
        const lobby = this.lobbies.lobbyOf(userId);
        if (!lobby || lobby.visibility === 'private' || this.games.gameIdFor(userId)) return null;
        return lobby.code;
    }

    update(userId: string): PresenceUpdateMessage {
        return { userId, presence: this.presenceOf(userId), lobbyCode: this.joinableLobbyCode(userId) };
    }

    private async notifyFriends(userId: string): Promise<void> {
        const friendships = await this.friends.listFriendships(userId);
        const friendIds = friendships.flatMap((friendship) => friendship.userIds).filter((id) => id !== userId);
        this.realtime.emitToUsers(friendIds, PresenceEvents.FriendUpdate, this.update(userId));
    }
}
