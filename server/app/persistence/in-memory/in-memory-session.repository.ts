import { Injectable } from '@nestjs/common';
import type { Session } from '../models.js';
import type { SessionRepository } from '../repositories.js';

@Injectable()
export class InMemorySessionRepository implements SessionRepository {
    private readonly sessions = new Map<string, Session>();

    async create(session: Session): Promise<void> {
        this.sessions.set(session.token, { ...session });
    }

    async find(token: string): Promise<Session | null> {
        const session = this.sessions.get(token);
        if (!session) return null;
        if (session.expiresAt <= Date.now()) {
            this.sessions.delete(token);
            return null;
        }
        return { ...session };
    }

    async delete(token: string): Promise<void> {
        this.sessions.delete(token);
    }
}
