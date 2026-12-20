export type UserPresence = 'offline' | 'online' | 'inLobby' | 'inGame';

export interface PublicUser {
    id: string;
    username: string;
    displayName: string;
    /** A temporary account from "Play as guest". Guests can play but can't have friends. */
    isGuest: boolean;
}

export interface UserStats {
    matchesPlayed: number;
    matchesWon: number;
    handsWon: number;
    totalPoints: number;
}

export interface UserProfile extends PublicUser {
    createdAt: string;
    stats: UserStats;
}
