import type { FriendRequestsResponse } from '@common/dto/api.dto.js';
import type { FriendEntry, FriendRequest } from '@common/social/friends.js';
import { PresenceEvents } from '@common/socket-events/presence-events.js';
import type { FriendRequestRecord, User } from '@app/persistence/models.js';
import { FRIEND_REPOSITORY, USER_REPOSITORY, type FriendRepository, type UserRepository } from '@app/persistence/repositories.js';
import { RealtimeService } from '@app/realtime/realtime.service.js';
import { toPublicUser } from '@app/users/user-mapper.js';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PresenceService } from './presence.service.js';

@Injectable()
export class FriendsService {
    constructor(
        @Inject(USER_REPOSITORY) private readonly users: UserRepository,
        @Inject(FRIEND_REPOSITORY) private readonly friends: FriendRepository,
        private readonly realtime: RealtimeService,
        private readonly presence: PresenceService,
    ) {}

    async list(userId: string): Promise<FriendEntry[]> {
        const friendships = await this.friends.listFriendships(userId);
        const friendIds = friendships.map((friendship) => friendship.userIds.find((id) => id !== userId) as string);
        const users = await this.users.findManyByIds(friendIds);
        return friendships
            .flatMap((friendship): FriendEntry[] => {
                const friend = users.find((user) => friendship.userIds.includes(user.id) && user.id !== userId);
                if (!friend) return [];
                const update = this.presence.update(friend.id);
                return [{ user: toPublicUser(friend), presence: update.presence, lobbyCode: update.lobbyCode, since: friendship.since }];
            })
            .sort((a, b) => presenceRank(a) - presenceRank(b) || a.user.displayName.localeCompare(b.user.displayName));
    }

    async requests(userId: string): Promise<FriendRequestsResponse> {
        const pending = await this.friends.listPendingFor(userId);
        const views = await Promise.all(pending.map((request) => this.toView(request)));
        return {
            incoming: views.filter((request) => request.to.id === userId),
            outgoing: views.filter((request) => request.from.id === userId),
        };
    }

    /** Sends a request. If the other player already asked you, this accepts theirs instead. */
    async sendRequest(userId: string, username: unknown): Promise<FriendRequest> {
        if (typeof username !== 'string' || !username.trim()) throw new BadRequestException('Enter a username');
        const sender = await this.users.findById(userId);
        if (!sender || sender.isGuest) throw new ForbiddenException('Create an account to add friends');
        const target = await this.users.findByUsername(username.trim());
        // Guests can't have friends, so they can't be found either.
        if (!target || target.isGuest) throw new NotFoundException('No player with that username');
        if (target.id === userId) throw new BadRequestException('You can’t add yourself');
        if (await this.friends.areFriends(userId, target.id)) throw new ConflictException('You are already friends');

        const existing = await this.friends.findPendingBetween(userId, target.id);
        if (existing && existing.fromUserId === target.id) return this.accept(userId, existing.id);
        if (existing) throw new ConflictException('Request already sent');

        const request = await this.friends.createRequest({
            id: randomUUID(),
            fromUserId: userId,
            toUserId: target.id,
            status: 'pending',
            createdAt: new Date().toISOString(),
        });
        const view = await this.toView(request);
        this.realtime.emitToUser(target.id, PresenceEvents.FriendRequest, view);
        return view;
    }

    async accept(userId: string, requestId: string): Promise<FriendRequest> {
        const request = await this.requirePending(requestId);
        if (request.toUserId !== userId) throw new ForbiddenException('That request isn’t for you');
        const updated = await this.friends.updateRequest(request.id, { status: 'accepted' });
        await this.friends.addFriendship({ userIds: [request.fromUserId, request.toUserId], since: new Date().toISOString() });
        this.realtime.emitToUsers([request.fromUserId, request.toUserId], PresenceEvents.FriendsChanged);
        return this.toView(updated);
    }

    async decline(userId: string, requestId: string): Promise<FriendRequest> {
        const request = await this.requirePending(requestId);
        // The recipient declines; the sender can cancel their own request the same way.
        if (request.toUserId !== userId && request.fromUserId !== userId) throw new ForbiddenException('That request isn’t yours');
        const updated = await this.friends.updateRequest(request.id, { status: 'declined' });
        this.realtime.emitToUsers([request.fromUserId, request.toUserId], PresenceEvents.FriendsChanged);
        return this.toView(updated);
    }

    async remove(userId: string, friendId: string): Promise<void> {
        if (!(await this.friends.removeFriendship(userId, friendId))) throw new NotFoundException('You are not friends');
        this.realtime.emitToUsers([userId, friendId], PresenceEvents.FriendsChanged);
    }

    private async requirePending(requestId: string): Promise<FriendRequestRecord> {
        const request = await this.friends.findRequest(requestId);
        if (!request || request.status !== 'pending') throw new NotFoundException('That request is no longer pending');
        return request;
    }

    private async toView(request: FriendRequestRecord): Promise<FriendRequest> {
        const [from, to] = await Promise.all([this.users.findById(request.fromUserId), this.users.findById(request.toUserId)]);
        return {
            id: request.id,
            from: toPublicUser(from as User),
            to: toPublicUser(to as User),
            status: request.status,
            createdAt: request.createdAt,
        };
    }
}

function presenceRank(entry: FriendEntry): number {
    return ['inLobby', 'online', 'inGame', 'offline'].indexOf(entry.presence);
}
