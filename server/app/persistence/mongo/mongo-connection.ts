import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { MongoClient, type Db } from 'mongodb';

const DEFAULT_DATABASE = 'dongbei-mahjong';
/** How long to look for the database before giving up, at startup and during a request. */
const CONNECT_TIMEOUT_MS = 10_000;

export const MONGO_CONNECTION = Symbol('MongoConnection');

/** `MONGODB_URI`, or null to keep everything in memory. */
export function mongoUri(): string | null {
    return process.env.MONGODB_URI?.trim() || null;
}

/** The server's one connection pool. Nest closes it when the app shuts down. */
export class MongoConnection implements OnModuleDestroy {
    private constructor(
        private readonly client: MongoClient,
        readonly db: Db,
    ) {}

    static async open(uri: string, database = process.env.MONGODB_DATABASE?.trim() || DEFAULT_DATABASE): Promise<MongoConnection> {
        const client = new MongoClient(uri, { serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS });
        try {
            await client.connect();
            const db = client.db(database);
            await createIndexes(db);
            new Logger(MongoConnection.name).log(`Using MongoDB database "${database}"`);
            return new MongoConnection(client, db);
        } catch (error) {
            await client.close();
            const reason = error instanceof Error ? error.message : String(error);
            throw new Error(
                `Can't use MongoDB (${reason}). Check MONGODB_URI, and that Atlas allows this computer's IP address under Network Access.`,
                { cause: error },
            );
        }
    }

    async onModuleDestroy(): Promise<void> {
        await this.client.close();
    }
}

/** Safe to run on every start: MongoDB skips indexes that already exist. */
async function createIndexes(db: Db): Promise<void> {
    await Promise.all([
        db.collection('users').createIndex({ usernameKey: 1 }, { unique: true }),
        db.collection('users').createIndex({ createdAt: 1 }, { partialFilterExpression: { isGuest: true } }),
        // MongoDB deletes sessions by itself once they expire.
        db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        db.collection('friendRequests').createIndex({ fromUserId: 1, status: 1 }),
        db.collection('friendRequests').createIndex({ toUserId: 1, status: 1 }),
        db.collection('friendships').createIndex({ userIds: 1 }),
        db.collection('matches').createIndex({ 'players.userId': 1, endedAt: -1 }),
    ]);
}
