import { MongoServerError, type Collection, type Db } from 'mongodb';
import type { User } from '../models.js';
import type { UserRepository } from '../repositories.js';
import { fromDocument, toDocument, type Stored } from './documents.js';

/** `usernameKey` is the lower-case username: unique, so two people can't register the same name at the same moment. */
type UserDocument = Stored<User> & { usernameKey: string };

const DUPLICATE_KEY = 11000;

export class MongoUserRepository implements UserRepository {
    private readonly users: Collection<UserDocument>;

    constructor(db: Db) {
        this.users = db.collection<UserDocument>('users');
    }

    async create(user: User): Promise<User> {
        await this.rejectTakenName(user.username, () => this.users.insertOne({ ...toDocument(user), usernameKey: user.username.toLowerCase() }));
        return structuredClone(user);
    }

    async findById(id: string): Promise<User | null> {
        return toUser(await this.users.findOne({ _id: id }));
    }

    /** In the order of `ids`, like the in-memory version. */
    async findManyByIds(ids: readonly string[]): Promise<User[]> {
        if (ids.length === 0) return [];
        const documents = await this.users.find({ _id: { $in: [...ids] } }).toArray();
        const byId = new Map(documents.map((document) => [document._id, document]));
        return ids.flatMap((id) => toUser(byId.get(id) ?? null) ?? []);
    }

    async findByUsername(username: string): Promise<User | null> {
        return toUser(await this.users.findOne({ usernameKey: username.toLowerCase() }));
    }

    async search(query: string, limit: number): Promise<User[]> {
        // Escaped, so what the player types is matched as plain text.
        const contains = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const documents = await this.users
            .find({ $or: [{ username: contains }, { displayName: contains }] })
            .sort({ usernameKey: 1 })
            .limit(limit)
            .toArray();
        return documents.flatMap((document) => toUser(document) ?? []);
    }

    async update(id: string, patch: Partial<Omit<User, 'id'>>): Promise<User> {
        const change = patch.username === undefined ? patch : { ...patch, usernameKey: patch.username.toLowerCase() };
        const updated = await this.rejectTakenName(patch.username, () =>
            this.users.findOneAndUpdate({ _id: id }, { $set: change }, { returnDocument: 'after' }),
        );
        const user = toUser(updated);
        if (!user) throw new Error(`No user ${id}`);
        return user;
    }

    async findGuestsCreatedBefore(time: string): Promise<User[]> {
        const documents = await this.users.find({ isGuest: true, createdAt: { $lt: time } }).toArray();
        return documents.flatMap((document) => toUser(document) ?? []);
    }

    async deleteGuest(id: string): Promise<boolean> {
        // One step, so a guest who creates an account at this very moment is never deleted.
        const { deletedCount } = await this.users.deleteOne({ _id: id, isGuest: true });
        return deletedCount === 1;
    }

    private async rejectTakenName<T>(username: string | undefined, write: () => Promise<T>): Promise<T> {
        try {
            return await write();
        } catch (error) {
            if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) throw new Error(`Username ${username} is taken`, { cause: error });
            throw error;
        }
    }
}

function toUser(document: UserDocument | null): User | null {
    if (!document) return null;
    const { usernameKey: _, ...user } = document;
    return fromDocument<User>(user);
}
