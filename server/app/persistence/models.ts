import type { HandResult } from '@common/game/scoring.js';
import type { Seat } from '@common/game/seat.js';
import type { FriendRequestStatus } from '@common/social/friends.js';
import type { UserStats } from '@common/social/user.js';

/** Stored records. With a real database these become tables or collections. */

export interface User {
    id: string;
    username: string;
    displayName: string;
    passwordHash: string;
    passwordSalt: string;
    createdAt: string;
    stats: UserStats;
    /** Created by "Play as guest": no usable password, no friends. */
    isGuest: boolean;
}

export interface Session {
    token: string;
    userId: string;
    expiresAt: number;
}

export interface FriendRequestRecord {
    id: string;
    fromUserId: string;
    toUserId: string;
    status: FriendRequestStatus;
    createdAt: string;
}

export interface Friendship {
    userIds: [string, string];
    since: string;
}

export interface MatchPlayerRecord {
    userId: string;
    displayName: string;
    seat: Seat;
    score: number;
    rank: number;
}

export interface MatchRecord {
    id: string;
    endedAt: string;
    players: MatchPlayerRecord[];
    hands: HandResult[];
}
