import type { Collection, Db } from 'mongodb';
import type { FriendRequestRecord, Friendship } from '../models.js';
import type { FriendRepository } from '../repositories.js';
import { fromDocument, toDocument, type Stored } from './documents.js';

/** `_id` is the pair of user ids in a fixed order, so two players can only be friends once. */
type FriendshipDocument = Friendship & { _id: string };

const pairKey = (a: string, b: string): string => [a, b].sort().join('|');

export class MongoFriendRepository implements FriendRepository {
    private readonly requests: Collection<Stored<FriendRequestRecord>>;
    private readonly friendships: Collection<FriendshipDocument>;

    constructor(db: Db) {
        this.requests = db.collection<Stored<FriendRequestRecord>>('friendRequests');
        this.friendships = db.collection<FriendshipDocument>('friendships');
    }

    async createRequest(request: FriendRequestRecord): Promise<FriendRequestRecord> {
        await this.requests.insertOne(toDocument(request));
        return { ...request };
    }

    async findRequest(id: string): Promise<FriendRequestRecord | null> {
        const request = await this.requests.findOne({ _id: id });
        return request ? fromDocument<FriendRequestRecord>(request) : null;
    }

    async findPendingBetween(userA: string, userB: string): Promise<FriendRequestRecord | null> {
        const request = await this.requests.findOne({
            status: 'pending',
            $or: [
                { fromUserId: userA, toUserId: userB },
                { fromUserId: userB, toUserId: userA },
            ],
        });
        return request ? fromDocument<FriendRequestRecord>(request) : null;
    }

    async listPendingFor(userId: string): Promise<FriendRequestRecord[]> {
        const requests = await this.requests
            .find({ status: 'pending', $or: [{ fromUserId: userId }, { toUserId: userId }] })
            .sort({ createdAt: 1 })
            .toArray();
        return requests.map((request) => fromDocument<FriendRequestRecord>(request));
    }

    async updateRequest(id: string, patch: Partial<Omit<FriendRequestRecord, 'id'>>): Promise<FriendRequestRecord> {
        const updated = await this.requests.findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
        if (!updated) throw new Error(`No friend request ${id}`);
        return fromDocument<FriendRequestRecord>(updated);
    }

    async addFriendship({ userIds, since }: Friendship): Promise<void> {
        await this.friendships.replaceOne({ _id: pairKey(...userIds) }, { userIds, since }, { upsert: true });
    }

    async removeFriendship(userA: string, userB: string): Promise<boolean> {
        const { deletedCount } = await this.friendships.deleteOne({ _id: pairKey(userA, userB) });
        return deletedCount === 1;
    }

    async areFriends(userA: string, userB: string): Promise<boolean> {
        return (await this.friendships.countDocuments({ _id: pairKey(userA, userB) }, { limit: 1 })) === 1;
    }

    async listFriendships(userId: string): Promise<Friendship[]> {
        const friendships = await this.friendships.find({ userIds: userId }).sort({ since: 1 }).toArray();
        return friendships.map(({ userIds, since }) => ({ userIds, since }));
    }
}
