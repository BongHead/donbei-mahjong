import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { AuthResponse, LoginRequest, RegisterRequest, UpgradeRequest } from '@common/dto/auth.dto';
import type { PublicUser } from '@common/social/user';
import { ApiService } from './api.service';

/**
 * The token is kept in sessionStorage: each browser tab has its own sign-in, so several accounts can play from one
 * browser (handy for testing a 4-player table). Closing the tab signs out.
 */
const TOKEN_KEY = 'mahjong.token';

@Injectable({ providedIn: 'root' })
export class AuthService {
    private readonly api = inject(ApiService);
    private readonly router = inject(Router);

    readonly token = signal<string | null>(sessionStorage.getItem(TOKEN_KEY));
    readonly user = signal<PublicUser | null>(null);
    readonly isSignedIn = computed(() => this.token() !== null);
    readonly isGuest = computed(() => this.user()?.isGuest ?? false);

    /** Called once at startup: checks the stored token is still valid. */
    async restore(): Promise<void> {
        if (!this.token()) return;
        try {
            const profile = await this.api.me();
            this.user.set({ id: profile.id, username: profile.username, displayName: profile.displayName, isGuest: profile.isGuest });
        } catch {
            this.clear();
        }
    }

    async login(request: LoginRequest): Promise<void> {
        this.store(await this.api.login(request));
    }

    async register(request: RegisterRequest): Promise<void> {
        this.store(await this.api.register(request));
    }

    /** A temporary account that can play right away. */
    async playAsGuest(displayName?: string): Promise<void> {
        this.store(await this.api.guest({ displayName: displayName?.trim() || undefined }));
    }

    /** Turns the current guest into a regular account (same player, same stats). */
    async upgrade(request: UpgradeRequest): Promise<void> {
        this.store(await this.api.upgrade(request));
    }

    async logout(): Promise<void> {
        try {
            await this.api.logout();
        } catch {
            // Signing out locally is enough if the server is unreachable.
        }
        this.clear();
        await this.router.navigateByUrl('/login');
    }

    /** The session expired or was revoked. */
    async sessionLost(): Promise<void> {
        this.clear();
        await this.router.navigateByUrl('/login');
    }

    private store(response: AuthResponse): void {
        sessionStorage.setItem(TOKEN_KEY, response.token);
        this.token.set(response.token);
        this.user.set(response.user);
    }

    private clear(): void {
        sessionStorage.removeItem(TOKEN_KEY);
        this.token.set(null);
        this.user.set(null);
    }
}
