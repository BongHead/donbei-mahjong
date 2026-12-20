import type { PublicUser, UserProfile, UserStats } from '@common/social/user.js';
import type { User } from '@app/persistence/models.js';

export const EMPTY_STATS: Readonly<UserStats> = { matchesPlayed: 0, matchesWon: 0, handsWon: 0, totalPoints: 0 };

export function toPublicUser(user: User): PublicUser {
    return { id: user.id, username: user.username, displayName: user.displayName, isGuest: user.isGuest };
}

export function toProfile(user: User): UserProfile {
    return { ...toPublicUser(user), createdAt: user.createdAt, stats: { ...user.stats } };
}
