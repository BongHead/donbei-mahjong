import type { Collection, Db } from 'mongodb';
import type { MatchRecord } from '../models.js';
import type { MatchRepository } from '../repositories.js';
import { fromDocument, toDocument, type Stored } from './documents.js';

export class MongoMatchRepository implements MatchRepository {
    private readonly matches: Collection<Stored<MatchRecord>>;

    constructor(db: Db) {
        this.matches = db.collection<Stored<MatchRecord>>('matches');
    }

    async save(match: MatchRecord): Promise<void> {
        const { _id, ...rest } = toDocument(match);
        await this.matches.replaceOne({ _id }, rest, { upsert: true });
    }

    async findById(id: string): Promise<MatchRecord | null> {
        const match = await this.matches.findOne({ _id: id });
        return match ? fromDocument<MatchRecord>(match) : null;
    }

    async listForUser(userId: string, limit: number): Promise<MatchRecord[]> {
        const matches = await this.matches.find({ 'players.userId': userId }).sort({ endedAt: -1 }).limit(limit).toArray();
        return matches.map((match) => fromDocument<MatchRecord>(match));
    }
}
