import { Injectable } from '@nestjs/common';
import type { MatchRecord } from '../models.js';
import type { MatchRepository } from '../repositories.js';

@Injectable()
export class InMemoryMatchRepository implements MatchRepository {
    private readonly matches = new Map<string, MatchRecord>();

    async save(match: MatchRecord): Promise<void> {
        this.matches.set(match.id, structuredClone(match));
    }

    async findById(id: string): Promise<MatchRecord | null> {
        const match = this.matches.get(id);
        return match ? structuredClone(match) : null;
    }

    async listForUser(userId: string, limit: number): Promise<MatchRecord[]> {
        return [...this.matches.values()]
            .filter((match) => match.players.some((player) => player.userId === userId))
            .sort((a, b) => b.endedAt.localeCompare(a.endedAt))
            .slice(0, limit)
            .map((match) => structuredClone(match));
    }
}
