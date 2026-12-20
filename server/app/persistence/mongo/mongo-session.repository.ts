import type { Collection, Db } from 'mongodb';
import { createHash } from 'node:crypto';
import type { Session } from '../models.js';
import type { SessionRepository } from '../repositories.js';

interface SessionDocument {
    /** Hash of the token. Someone who can read the database still can't sign in as a player. */
    _id: string;
    userId: string;
    expiresAt: Date;
}

const hash = (token: string): string => createHash('sha256').update(token).digest('base64url');

export class MongoSessionRepository implements SessionRepository {
    private readonly sessions: Collection<SessionDocument>;

    constructor(db: Db) {
        this.sessions = db.collection<SessionDocument>('sessions');
    }

    /** Replaces a session with the same token (a guest who creates an account keeps their token). */
    async create({ token, userId, expiresAt }: Session): Promise<void> {
        await this.sessions.replaceOne({ _id: hash(token) }, { userId, expiresAt: new Date(expiresAt) }, { upsert: true });
    }

    async find(token: string): Promise<Session | null> {
        // MongoDB removes expired sessions about once a minute, so check the time as well.
        const session = await this.sessions.findOne({ _id: hash(token), expiresAt: { $gt: new Date() } });
        return session ? { token, userId: session.userId, expiresAt: session.expiresAt.getTime() } : null;
    }

    async delete(token: string): Promise<void> {
        await this.sessions.deleteOne({ _id: hash(token) });
    }
}
