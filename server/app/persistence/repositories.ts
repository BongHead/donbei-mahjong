import type { FriendRequestRecord, Friendship, MatchRecord, Session, User } from './models.js';

/**
 * Storage interfaces. The services only see these, so moving to a database means writing new implementations and
 * binding them in PersistenceModule. Methods are async for that reason, even though the in-memory versions aren't.
 */

export const USER_REPOSITORY = Symbol('UserRepository');
export const SESSION_REPOSITORY = Symbol('SessionRepository');
export const FRIEND_REPOSITORY = Symbol('FriendRepository');
export const MATCH_REPOSITORY = Symbol('MatchRepository');

export interface UserRepository {
    create(user: User): Promise<User>;
    findById(id: string): Promise<User | null>;
    findManyByIds(ids: readonly string[]): Promise<User[]>;
    /** Case-insensitive. */
    findByUsername(username: string): Promise<User | null>;
    /** Usernames or display names containing `query`, case-insensitive. */
    search(query: string, limit: number): Promise<User[]>;
    update(id: string, patch: Partial<Omit<User, 'id'>>): Promise<User>;
    /** Guests created before this time (ISO format). */
    findGuestsCreatedBefore(time: string): Promise<User[]>;
    /** Deletes the user only if they are (still) a guest. Returns whether they were. */
    deleteGuest(id: string): Promise<boolean>;
}

export interface SessionRepository {
    create(session: Session): Promise<void>;
    find(token: string): Promise<Session | null>;
    delete(token: string): Promise<void>;
}

export interface FriendRepository {
    createRequest(request: FriendRequestRecord): Promise<FriendRequestRecord>;
    findRequest(id: string): Promise<FriendRequestRecord | null>;
    /** A pending request between the two users, in either direction. */
    findPendingBetween(userA: string, userB: string): Promise<FriendRequestRecord | null>;
    listPendingFor(userId: string): Promise<FriendRequestRecord[]>;
    updateRequest(id: string, patch: Partial<Omit<FriendRequestRecord, 'id'>>): Promise<FriendRequestRecord>;
    addFriendship(friendship: Friendship): Promise<void>;
    removeFriendship(userA: string, userB: string): Promise<boolean>;
    areFriends(userA: string, userB: string): Promise<boolean>;
    listFriendships(userId: string): Promise<Friendship[]>;
}

export interface MatchRepository {
    save(match: MatchRecord): Promise<void>;
    findById(id: string): Promise<MatchRecord | null>;
    /** Most recent first. */
    listForUser(userId: string, limit: number): Promise<MatchRecord[]>;
}
