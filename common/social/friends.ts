import type { PublicUser, UserPresence } from './user.js';

export type FriendRequestStatus = 'pending' | 'accepted' | 'declined';

export interface FriendRequest {
    id: string;
    from: PublicUser;
    to: PublicUser;
    status: FriendRequestStatus;
    createdAt: string;
}

export interface FriendEntry {
    user: PublicUser;
    presence: UserPresence;
    /** Lobby code the friend is in, if it's one you can join. */
    lobbyCode: string | null;
    since: string;
}
