import type { AuthResponse } from '@common/dto/auth.dto.js';
import type { LobbyDetail } from '@common/lobby/lobby.js';
import type { PublicUser, UserProfile } from '@common/social/user.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import type { Ack } from '@common/socket-events/payloads.js';
import { AppModule } from '@app/app.module.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';

describe('guest play (e2e)', () => {
    let app: INestApplication;
    let baseUrl: string;

    const api = async <T>(path: string, init: { method?: string; token?: string; body?: unknown } = {}): Promise<{ status: number; body: T }> => {
        const response = await fetch(`${baseUrl}/api${path}`, {
            method: init.method ?? 'GET',
            headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
        });
        const text = await response.text();
        return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
    };

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api');
        await app.listen(0);
        baseUrl = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
    });

    afterAll(async () => {
        await app.close();
    });

    it('creates a guest with a generated name, or the nickname given', async () => {
        const anonymous = await api<AuthResponse>('/auth/guest', { method: 'POST', body: {} });
        expect(anonymous.status).toBe(201);
        expect(anonymous.body.user.isGuest).toBe(true);
        expect(anonymous.body.user.username).toMatch(/^guest_[0-9a-f]{6}$/);
        expect(anonymous.body.user.displayName).toMatch(/^Guest \d{4}$/);

        const named = await api<AuthResponse>('/auth/guest', { method: 'POST', body: { displayName: '  Ann  ' } });
        expect(named.body.user.displayName).toBe('Ann');
        const me = await api<UserProfile>('/auth/me', { token: named.body.token });
        expect(me.body).toMatchObject({ displayName: 'Ann', isGuest: true });

        expect((await api('/auth/guest', { method: 'POST', body: { displayName: 'x'.repeat(25) } })).status).toBe(400);
    });

    it('lets a guest create a lobby and play', async () => {
        const guest = await api<AuthResponse>('/auth/guest', { method: 'POST', body: {} });
        const socket = io(baseUrl, { auth: { token: guest.body.token }, transports: ['websocket'] });
        const created = await new Promise<Ack<{ lobby: LobbyDetail }>>((resolve) =>
            socket.emit(LobbyEvents.Create, { name: 'Guest table', visibility: 'public' }, resolve),
        );
        socket.disconnect();
        expect(created.ok).toBe(true);
        if (created.ok) expect(created.lobby.seats[0].user).toMatchObject({ isGuest: true });
    });

    it('keeps guests out of friends: they can’t send requests or be found', async () => {
        const guest = await api<AuthResponse>('/auth/guest', { method: 'POST', body: { displayName: 'Zed' } });
        const member = await api<AuthResponse>('/auth/register', { method: 'POST', body: { username: 'member', password: 'password1' } });

        const fromGuest = await api<{ message: string }>('/friends/requests', {
            method: 'POST',
            token: guest.body.token,
            body: { username: 'member' },
        });
        expect(fromGuest.status).toBe(403);
        expect(fromGuest.body.message).toBe('Create an account to add friends');

        const toGuest = await api('/friends/requests', { method: 'POST', token: member.body.token, body: { username: guest.body.user.username } });
        expect(toGuest.status).toBe(404);

        const search = await api<PublicUser[]>('/users/search?q=guest', { token: member.body.token });
        expect(search.body).toEqual([]);
        const byName = await api<PublicUser[]>('/users/search?q=Zed', { token: member.body.token });
        expect(byName.body).toEqual([]);
    });

    it('turns a guest into a regular account, keeping the same player and token', async () => {
        const guest = await api<AuthResponse>('/auth/guest', { method: 'POST', body: { displayName: 'Kim' } });
        const { token } = guest.body;

        expect((await api('/auth/upgrade', { method: 'POST', token, body: { username: 'guest_kim', password: 'password1' } })).status).toBe(400);
        expect((await api('/auth/upgrade', { method: 'POST', token, body: { username: 'kim', password: 'short' } })).status).toBe(400);

        const upgraded = await api<AuthResponse>('/auth/upgrade', { method: 'POST', token, body: { username: 'kim', password: 'password1' } });
        expect(upgraded.status).toBe(200);
        expect(upgraded.body.token).toBe(token);
        expect(upgraded.body.user).toEqual({ id: guest.body.user.id, username: 'kim', displayName: 'Kim', isGuest: false });

        expect((await api<UserProfile>('/auth/me', { token })).body.isGuest).toBe(false);
        const login = await api<AuthResponse>('/auth/login', { method: 'POST', body: { username: 'kim', password: 'password1' } });
        expect(login.body.user.id).toBe(guest.body.user.id);

        const again = await api('/auth/upgrade', { method: 'POST', token, body: { username: 'kim2', password: 'password1' } });
        expect(again.status).toBe(403);
        const taken = await api<AuthResponse>('/auth/guest', { method: 'POST', body: {} });
        expect(
            (await api('/auth/upgrade', { method: 'POST', token: taken.body.token, body: { username: 'KIM', password: 'password1' } })).status,
        ).toBe(409);
    });

    it('does not let anyone register a guest-style username', async () => {
        const response = await api('/auth/register', { method: 'POST', body: { username: 'guest_abc', password: 'password1' } });
        expect(response.status).toBe(400);
    });
});
