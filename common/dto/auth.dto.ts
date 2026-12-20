import type { PublicUser } from '../social/user.js';

export interface RegisterRequest {
    username: string;
    password: string;
    displayName?: string;
}

export interface LoginRequest {
    username: string;
    password: string;
}

/** "Play as guest". Without a name the server picks one like "Guest 4821". */
export interface GuestRequest {
    displayName?: string;
}

/** Turns the signed-in guest into a regular account, keeping its stats and current game. */
export type UpgradeRequest = RegisterRequest;

export interface AuthResponse {
    token: string;
    user: PublicUser;
}

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const DISPLAY_NAME_MAX_LENGTH = 24;
/** Guest usernames start with this; regular accounts can't use it. */
export const GUEST_USERNAME_PREFIX = 'guest_';
