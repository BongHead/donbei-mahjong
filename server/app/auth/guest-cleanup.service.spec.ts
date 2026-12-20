import { InMemoryUserRepository } from '@app/persistence/in-memory/in-memory-user.repository.js';
import type { User } from '@app/persistence/models.js';
import { AppEvents, type AppEvent } from '@app/realtime/app-events.js';
import { RealtimeService } from '@app/realtime/realtime.service.js';
import { EMPTY_STATS } from '@app/users/user-mapper.js';
import { GuestCleanupService } from './guest-cleanup.service.js';

const HOUR_MS = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-20T12:00:00.000Z');

describe('GuestCleanupService', () => {
    const setUp = async () => {
        const users = new InMemoryUserRepository();
        const realtime = new RealtimeService();
        const events = new AppEvents();
        const seen: AppEvent[] = [];
        events.events$.subscribe((event) => seen.push(event));
        const add = (id: string, ageHours: number, isGuest: boolean) =>
            users.create({
                id,
                username: id,
                displayName: id,
                passwordHash: '',
                passwordSalt: '',
                createdAt: new Date(NOW - ageHours * HOUR_MS).toISOString(),
                stats: { ...EMPTY_STATS },
                isGuest,
            } satisfies User);
        await add('old_guest', 25, true);
        await add('new_guest', 23, true);
        await add('playing_guest', 25, true);
        await add('member', 500, false);
        realtime.addSocket('playing_guest', 'socket');
        return { users, realtime, seen, cleanup: new GuestCleanupService(users, events, realtime) };
    };

    it('deletes guests whose session has expired, but nobody else', async () => {
        const { users, seen, cleanup } = await setUp();
        await cleanup.deleteExpired(NOW);
        expect(await users.findById('old_guest')).toBeNull();
        for (const id of ['new_guest', 'playing_guest', 'member']) expect(await users.findById(id)).not.toBeNull();
        expect(seen).toEqual([{ type: 'guestLeft', userId: 'old_guest' }]);
    });

    it('waits for a guest who is still playing', async () => {
        const { users, realtime, cleanup } = await setUp();
        realtime.removeSocket('playing_guest', 'socket');
        await cleanup.deleteExpired(NOW);
        expect(await users.findById('playing_guest')).toBeNull();
    });
});
