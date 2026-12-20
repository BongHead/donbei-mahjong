import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { HealthResponse } from '@common/api/health';
import type { CurrentGameResponse, FriendRequestsResponse, FriendsResponse, MatchHistoryEntry } from '@common/dto/api.dto';
import type { AuthResponse, GuestRequest, LoginRequest, RegisterRequest, UpgradeRequest } from '@common/dto/auth.dto';
import type { LobbyDetail, LobbySummary } from '@common/lobby/lobby';
import type { FriendRequest } from '@common/social/friends';
import type { PublicUser, UserProfile } from '@common/social/user';
import { firstValueFrom, type Observable } from 'rxjs';

/** Base path for REST calls. In development, `proxy.conf.json` forwards it to the NestJS server. */
export const API_BASE = '/api';

/** Typed REST calls. The auth interceptor adds the token. */
@Injectable({ providedIn: 'root' })
export class ApiService {
    private readonly http = inject(HttpClient);

    getHealth(): Observable<HealthResponse> {
        return this.http.get<HealthResponse>(`${API_BASE}/health`);
    }

    register(body: RegisterRequest): Promise<AuthResponse> {
        return firstValueFrom(this.http.post<AuthResponse>(`${API_BASE}/auth/register`, body));
    }

    login(body: LoginRequest): Promise<AuthResponse> {
        return firstValueFrom(this.http.post<AuthResponse>(`${API_BASE}/auth/login`, body));
    }

    guest(body: GuestRequest): Promise<AuthResponse> {
        return firstValueFrom(this.http.post<AuthResponse>(`${API_BASE}/auth/guest`, body));
    }

    upgrade(body: UpgradeRequest): Promise<AuthResponse> {
        return firstValueFrom(this.http.post<AuthResponse>(`${API_BASE}/auth/upgrade`, body));
    }

    logout(): Promise<void> {
        return firstValueFrom(this.http.post<void>(`${API_BASE}/auth/logout`, {}));
    }

    me(): Promise<UserProfile> {
        return firstValueFrom(this.http.get<UserProfile>(`${API_BASE}/auth/me`));
    }

    profile(userId: string): Promise<UserProfile> {
        return firstValueFrom(this.http.get<UserProfile>(`${API_BASE}/users/${encodeURIComponent(userId)}`));
    }

    matchHistory(userId: string): Promise<MatchHistoryEntry[]> {
        return firstValueFrom(this.http.get<MatchHistoryEntry[]>(`${API_BASE}/users/${encodeURIComponent(userId)}/matches`));
    }

    searchUsers(query: string): Promise<PublicUser[]> {
        return firstValueFrom(this.http.get<PublicUser[]>(`${API_BASE}/users/search`, { params: { q: query } }));
    }

    friends(): Promise<FriendsResponse> {
        return firstValueFrom(this.http.get<FriendsResponse>(`${API_BASE}/friends`));
    }

    friendRequests(): Promise<FriendRequestsResponse> {
        return firstValueFrom(this.http.get<FriendRequestsResponse>(`${API_BASE}/friends/requests`));
    }

    sendFriendRequest(username: string): Promise<FriendRequest> {
        return firstValueFrom(this.http.post<FriendRequest>(`${API_BASE}/friends/requests`, { username }));
    }

    acceptFriendRequest(id: string): Promise<FriendRequest> {
        return firstValueFrom(this.http.post<FriendRequest>(`${API_BASE}/friends/requests/${id}/accept`, {}));
    }

    declineFriendRequest(id: string): Promise<FriendRequest> {
        return firstValueFrom(this.http.post<FriendRequest>(`${API_BASE}/friends/requests/${id}/decline`, {}));
    }

    removeFriend(userId: string): Promise<void> {
        return firstValueFrom(this.http.delete<void>(`${API_BASE}/friends/${encodeURIComponent(userId)}`));
    }

    lobbies(): Promise<LobbySummary[]> {
        return firstValueFrom(this.http.get<LobbySummary[]>(`${API_BASE}/lobbies`));
    }

    currentLobby(): Promise<{ lobby: LobbyDetail | null }> {
        return firstValueFrom(this.http.get<{ lobby: LobbyDetail | null }>(`${API_BASE}/lobbies/current`));
    }

    currentGame(): Promise<CurrentGameResponse> {
        return firstValueFrom(this.http.get<CurrentGameResponse>(`${API_BASE}/games/current`));
    }
}

/** The message from a failed request (Nest sends `{ message }`), for showing to the player. */
export function errorMessage(error: unknown, fallback = 'Something went wrong'): string {
    const body = (error as { error?: { message?: unknown } })?.error;
    const message = body?.message;
    if (Array.isArray(message)) return message.join(', ');
    if (typeof message === 'string') return message;
    if ((error as { status?: number })?.status === 0) return 'The server is unreachable';
    return fallback;
}
