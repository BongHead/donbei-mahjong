import { Injectable } from '@nestjs/common';
import type { User } from '../models.js';
import type { UserRepository } from '../repositories.js';

@Injectable()
export class InMemoryUserRepository implements UserRepository {
    private readonly users = new Map<string, User>();

    async create(user: User): Promise<User> {
        if (await this.findByUsername(user.username)) throw new Error(`Username ${user.username} is taken`);
        this.users.set(user.id, structuredClone(user));
        return structuredClone(user);
    }

    async findById(id: string): Promise<User | null> {
        const user = this.users.get(id);
        return user ? structuredClone(user) : null;
    }

    async findManyByIds(ids: readonly string[]): Promise<User[]> {
        return ids.flatMap((id) => {
            const user = this.users.get(id);
            return user ? [structuredClone(user)] : [];
        });
    }

    async findByUsername(username: string): Promise<User | null> {
        const wanted = username.toLowerCase();
        const user = [...this.users.values()].find((candidate) => candidate.username.toLowerCase() === wanted);
        return user ? structuredClone(user) : null;
    }

    async search(query: string, limit: number): Promise<User[]> {
        const wanted = query.toLowerCase();
        return [...this.users.values()]
            .filter((user) => user.username.toLowerCase().includes(wanted) || user.displayName.toLowerCase().includes(wanted))
            .sort((a, b) => a.username.localeCompare(b.username))
            .slice(0, limit)
            .map((user) => structuredClone(user));
    }

    async update(id: string, patch: Partial<Omit<User, 'id'>>): Promise<User> {
        const user = this.users.get(id);
        if (!user) throw new Error(`No user ${id}`);
        const updated = { ...user, ...structuredClone(patch) };
        this.users.set(id, updated);
        return structuredClone(updated);
    }

    async findGuestsCreatedBefore(time: string): Promise<User[]> {
        return [...this.users.values()].filter((user) => user.isGuest && user.createdAt < time).map((user) => structuredClone(user));
    }

    async deleteGuest(id: string): Promise<boolean> {
        return this.users.get(id)?.isGuest === true && this.users.delete(id);
    }
}
