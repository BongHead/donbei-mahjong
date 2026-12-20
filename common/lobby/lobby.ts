import type { PublicUser } from '../social/user.js';
import type { LobbySettings } from './lobby-settings.js';

export type LobbyVisibility = 'public' | 'friends' | 'private';
export type LobbyStatus = 'open' | 'full' | 'inGame';

export interface SeatInfo {
    /** Who sits here. For a bot, only `id` and `displayName` mean anything. */
    user: PublicUser | null;
    /** A computer player the host added. Always ready. */
    isBot: boolean;
    ready: boolean;
    /** The player's points in this lobby. Null for an empty seat. */
    points: number | null;
}

/** Shown in the lobby browser. */
export interface LobbySummary {
    id: string;
    code: string;
    name: string;
    host: PublicUser;
    visibility: LobbyVisibility;
    playerCount: number;
    status: LobbyStatus;
    settings: LobbySettings;
}

/** A lobby as one player sees it in the lobby browser. */
export interface LobbyListEntry extends LobbySummary {
    /** The player is in this lobby, or left it or lost their connection, and can go back. */
    rejoin: boolean;
}

/** Full lobby state, sent to everyone in the lobby. */
export interface LobbyDetail extends LobbySummary {
    seats: [SeatInfo, SeatInfo, SeatInfo, SeatInfo];
    gameId: string | null;
}
