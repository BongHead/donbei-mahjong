import { Injectable } from '@nestjs/common';
import type { FriendRequestRecord, Friendship } from '../models.js';
import type { FriendRepository } from '../repositories.js';

const pairKey = (a: string, b: string): string => [a, b].sort().join('|');

@Injectable()
export class InMemoryFriendRepository implements FriendRepository {
    private readonly requests = new Map<string, FriendRequestRecord>();
    private readonly friendships = new Map<string, Friendship>();

    async createRequest(request: FriendRequestRecord): Promise<FriendRequestRecord> {
        this.requests.set(request.id, { ...request });
        return { ...request };
    }

    async findRequest(id: string): Promise<FriendRequestRecord | null> {
        const request = this.requests.get(id);
        return request ? { ...request } : null;
    }

    async findPendingBetween(userA: string, userB: string): Promise<FriendRequestRecord | null> {
        const request = [...this.requests.values()].find(
            (candidate) => candidate.status === 'pending' && pairKey(candidate.fromUserId, candidate.toUserId) === pairKey(userA, userB),
        );
        return request ? { ...request } : null;
    }

    async listPendingFor(userId: string): Promise<FriendRequestRecord[]> {
        return [...this.requests.values()]
            .filter((request) => request.status === 'pending' && (request.fromUserId === userId || request.toUserId === userId))
            .map((request) => ({ ...request }));
    }

    async updateRequest(id: string, patch: Partial<Omit<FriendRequestRecord, 'id'>>): Promise<FriendRequestRecord> {
        const request = this.requests.get(id);
        if (!request) throw new Error(`No friend request ${id}`);
        const updated = { ...request, ...patch };
        this.requests.set(id, updated);
        return { ...updated };
    }

    async addFriendship(friendship: Friendship): Promise<void> {
        this.friendships.set(pairKey(...friendship.userIds), { userIds: [...friendship.userIds], since: friendship.since });
    }

    async removeFriendship(userA: string, userB: string): Promise<boolean> {
        return this.friendships.delete(pairKey(userA, userB));
    }

    async areFriends(userA: string, userB: string): Promise<boolean> {
        return this.friendships.has(pairKey(userA, userB));
    }

    async listFriendships(userId: string): Promise<Friendship[]> {
        return [...this.friendships.values()]
            .filter((friendship) => friendship.userIds.includes(userId))
            .map((friendship) => structuredClone(friendship));
    }
}
