import type { PlayerAction } from '../game/actions.js';
import type { GameEvent } from '../game/game-events.js';
import type { PlayerView } from '../game/player-view.js';
import type { LobbySettingsInput } from '../lobby/lobby-settings.js';
import type { LobbyVisibility } from '../lobby/lobby.js';
import type { PublicUser, UserPresence } from '../social/user.js';

/** The acknowledgement every client → server socket message gets back. */
export type Ack<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface GameActionRequest {
    gameId: string;
    /** The `version` of the view the player acted on. Stale actions are rejected. */
    version: number;
    action: PlayerAction;
}

export interface GameIdRequest {
    gameId: string;
}

export interface GameViewMessage {
    view: PlayerView;
    events: GameEvent[];
}

export interface GameStartedMessage {
    gameId: string;
}

export interface CreateLobbyRequest {
    name: string;
    visibility: LobbyVisibility;
    settings?: LobbySettingsInput;
}

export interface JoinLobbyRequest {
    code: string;
}

export interface ReadyRequest {
    ready: boolean;
}

export interface UserIdRequest {
    userId: string;
}

export interface LobbyInviteMessage {
    from: PublicUser;
    lobbyCode: string;
    lobbyName: string;
}

export interface PresenceUpdateMessage {
    userId: string;
    presence: UserPresence;
    lobbyCode: string | null;
}
