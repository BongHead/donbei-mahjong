import { EMPTY_STATS } from '@app/users/user-mapper.js';
import { randomUUID } from 'node:crypto';
import { InMemoryFriendRepository } from './in-memory/in-memory-friend.repository.js';
import { InMemoryMatchRepository } from './in-memory/in-memory-match.repository.js';
import { InMemorySessionRepository } from './in-memory/in-memory-session.repository.js';
import { InMemoryUserRepository } from './in-memory/in-memory-user.repository.js';
import type { FriendRequestRecord, MatchRecord, User } from './models.js';
import { MongoConnection } from './mongo/mongo-connection.js';
import { MongoFriendRepository } from './mongo/mongo-friend.repository.js';
import { MongoMatchRepository } from './mongo/mongo-match.repository.js';
import { MongoSessionRepository } from './mongo/mongo-session.repository.js';
import { MongoUserRepository } from './mongo/mongo-user.repository.js';
import type { FriendRepository, MatchRepository, SessionRepository, UserRepository } from './repositories.js';

interface Storage {
    users: UserRepository;
    sessions: SessionRepository;
    friends: FriendRepository;
    matches: MatchRepository;
    close(): Promise<void>;
}

const inMemory = async (): Promise<Storage> => ({
    users: new InMemoryUserRepository(),
    sessions: new InMemorySessionRepository(),
    friends: new InMemoryFriendRepository(),
    matches: new InMemoryMatchRepository(),
    close: async () => undefined,
});

/** A new, temporary database on the server, dropped afterwards. Never the real one. */
const mongo = (uri: string) => async (): Promise<Storage> => {
    const connection = await MongoConnection.open(uri, `mahjong-test-${randomUUID().slice(0, 8)}`);
    return {
        users: new MongoUserRepository(connection.db),
        sessions: new MongoSessionRepository(connection.db),
        friends: new MongoFriendRepository(connection.db),
        matches: new MongoMatchRepository(connection.db),
        close: async () => {
            await connection.db.dropDatabase();
            await connection.onModuleDestroy();
        },
    };
};

// MongoDB is only tested when TEST_MONGODB_URI is set, so the tests don't need a database.
const testUri = process.env.TEST_MONGODB_URI;
const storages: [string, () => Promise<Storage>][] = [['in memory', inMemory], ...(testUri ? [['MongoDB', mongo(testUri)] as never] : [])];

const user = (username: string, displayName = username): User => ({
    id: randomUUID(),
    username,
    displayName,
    passwordHash: 'hash',
    passwordSalt: 'salt',
    createdAt: '2026-12-20T00:00:00.000Z',
    stats: { ...EMPTY_STATS },
    isGuest: false,
});

describe.each(storages)('storage: %s', (_name, open) => {
    let storage: Storage;

    beforeAll(async () => {
        storage = await open();
    }, 30_000);

    afterAll(async () => {
        await storage?.close();
    }, 30_000);

    it('stores and finds users', async () => {
        const { users } = storage;
        const [ann, bob] = [user('Ann_1', 'Annie'), user('bob', 'Bob (B.)')];
        await users.create(ann);
        await users.create(bob);
        expect(await users.findById(ann.id)).toEqual(ann);
        expect(await users.findByUsername('aNN_1')).toEqual(ann);
        expect(await users.findByUsername('ann')).toBeNull();
        expect(await users.findManyByIds([bob.id, 'nobody', ann.id])).toEqual([bob, ann]);
        expect(await users.findManyByIds([])).toEqual([]);
    });

    it('does not allow the same username twice, whatever the case', async () => {
        const { users } = storage;
        await expect(users.create(user('ANN_1'))).rejects.toThrow('Username ANN_1 is taken');
    });

    it('searches names as plain text', async () => {
        const { users } = storage;
        const found = async (query: string, limit = 10) => (await users.search(query, limit)).map((match) => match.username);
        expect(await found('nni')).toEqual(['Ann_1']);
        expect(await found('(b.)')).toEqual(['bob']);
        expect(await found('.*')).toEqual([]);
        expect(await found('b', 1)).toEqual(['bob']);
    });

    it('updates users, including their username', async () => {
        const { users } = storage;
        const guest = await users.create({ ...user('guest_abc'), isGuest: true });
        const stats = { matchesPlayed: 3, matchesWon: 1, handsWon: 4, totalPoints: -12 };
        expect(await users.update(guest.id, { username: 'Carl', isGuest: false, stats })).toEqual({
            ...guest,
            username: 'Carl',
            isGuest: false,
            stats,
        });
        expect(await users.findByUsername('guest_abc')).toBeNull();
        expect((await users.findByUsername('carl'))?.stats).toEqual(stats);
        await expect(users.update('nobody', { displayName: 'X' })).rejects.toThrow('No user nobody');
    });

    it('finds old guests, and deletes guests but never regular users', async () => {
        const { users } = storage;
        const old = await users.create({ ...user('guest_old'), isGuest: true, createdAt: '2026-12-01T00:00:00.000Z' });
        await users.create({ ...user('guest_new'), isGuest: true, createdAt: '2026-12-19T00:00:00.000Z' });
        const member = await users.create({ ...user('member'), createdAt: '2026-11-01T00:00:00.000Z' });
        expect(await users.findGuestsCreatedBefore('2026-12-10T00:00:00.000Z')).toEqual([old]);

        expect(await users.deleteGuest(old.id)).toBe(true);
        expect(await users.deleteGuest(old.id)).toBe(false);
        expect(await users.findById(old.id)).toBeNull();
        expect(await users.deleteGuest(member.id)).toBe(false);
        expect(await users.findById(member.id)).toEqual(member);
    });

    it('keeps sessions until they expire or are deleted', async () => {
        const { sessions } = storage;
        const expiresAt = Date.now() + 60_000;
        await sessions.create({ token: 'live', userId: 'u1', expiresAt });
        await sessions.create({ token: 'old', userId: 'u1', expiresAt: Date.now() - 1 });
        expect(await sessions.find('live')).toEqual({ token: 'live', userId: 'u1', expiresAt });
        expect(await sessions.find('old')).toBeNull();

        await sessions.create({ token: 'live', userId: 'u1', expiresAt: expiresAt + 5 });
        expect((await sessions.find('live'))?.expiresAt).toBe(expiresAt + 5);
        await sessions.delete('live');
        expect(await sessions.find('live')).toBeNull();
    });

    it('stores friend requests and friendships', async () => {
        const { friends } = storage;
        const request: FriendRequestRecord = {
            id: randomUUID(),
            fromUserId: 'a',
            toUserId: 'b',
            status: 'pending',
            createdAt: '2026-12-20T00:00:00.000Z',
        };
        await friends.createRequest(request);
        expect(await friends.findRequest(request.id)).toEqual(request);
        expect(await friends.findPendingBetween('b', 'a')).toEqual(request);
        expect(await friends.listPendingFor('b')).toEqual([request]);

        expect(await friends.updateRequest(request.id, { status: 'accepted' })).toEqual({ ...request, status: 'accepted' });
        expect(await friends.findPendingBetween('a', 'b')).toBeNull();
        expect(await friends.listPendingFor('a')).toEqual([]);

        const friendship = { userIds: ['b', 'a'] as [string, string], since: '2026-12-20T00:00:00.000Z' };
        await friends.addFriendship(friendship);
        await friends.addFriendship(friendship);
        expect(await friends.areFriends('a', 'b')).toBe(true);
        expect(await friends.listFriendships('a')).toEqual([friendship]);
        expect(await friends.removeFriendship('a', 'b')).toBe(true);
        expect(await friends.removeFriendship('a', 'b')).toBe(false);
        expect(await friends.areFriends('b', 'a')).toBe(false);
    });

    it('stores matches and lists a player’s latest first', async () => {
        const { matches } = storage;
        const match = (day: number, userId: string): MatchRecord => ({
            id: randomUUID(),
            endedAt: `2026-12-0${day}T00:00:00.000Z`,
            players: [{ userId, displayName: userId, seat: 0, score: day, rank: 1 }],
            hands: [],
        });
        const [first, second, third, other] = [match(1, 'p'), match(2, 'p'), match(3, 'p'), match(4, 'q')];
        for (const record of [second, first, other, third]) await matches.save(record);
        expect(await matches.findById(first.id)).toEqual(first);
        expect(await matches.findById('nothing')).toBeNull();
        expect(await matches.listForUser('p', 2)).toEqual([third, second]);
    });
});
