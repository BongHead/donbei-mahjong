import type { PublicUser } from '../social/user.js';
import type { LobbySettings } from './lobby-settings.js';

export type LobbyVisibility = 'public' | 'friends' | 'private';
export type LobbyStatus = 'open' | 'full' | 'inGame';

export interface SeatInfo {
    user: PublicUser | null;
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

/** Full lobby state, sent to everyone in the lobby. */
export interface LobbyDetail extends LobbySummary {
    seats: [SeatInfo, SeatInfo, SeatInfo, SeatInfo];
    gameId: string | null;
}
