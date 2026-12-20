import type { AuthResponse } from '@common/dto/auth.dto.js';
import type { LobbyDetail } from '@common/lobby/lobby.js';
import type { PublicUser, UserProfile } from '@common/social/user.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import type { Ack } from '@common/socket-events/payloads.js';
import { AppModule } from '@app/app.module.js';
import { USER_REPOSITORY, type UserRepository } from '@app/persistence/repositories.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';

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

    it('deletes a guest who signs out, and takes them out of their lobby first', async () => {
        const users = app.get<UserRepository>(USER_REPOSITORY);
        const join = async (displayName: string) => {
            const { token, user } = (await api<AuthResponse>('/auth/guest', { method: 'POST', body: { displayName } })).body;
            const socket = io(baseUrl, { auth: { token }, transports: ['websocket'], forceNew: true });
            const player = { token, id: user.id, socket, lobby: undefined as LobbyDetail | undefined };
            socket.on(LobbyEvents.State, (lobby: LobbyDetail) => (player.lobby = lobby));
            await new Promise<void>((resolve) => socket.on('connect', resolve));
            return player;
        };
        const emit = (socket: Socket, event: string, payload: object) =>
            new Promise<Ack<{ lobby: LobbyDetail }>>((resolve) => socket.emit(event, payload, resolve));

        const host = await join('Host');
        const friend = await join('Friend');
        const created = await emit(host.socket, LobbyEvents.Create, { name: 'Table', visibility: 'private' });
        if (!created.ok) throw new Error(created.error);
        await emit(friend.socket, LobbyEvents.Join, { code: created.lobby.code });
        for (let i = 0; i < 2; i++) await emit(host.socket, LobbyEvents.AddBot, {});
        await emit(friend.socket, LobbyEvents.Ready, { ready: true });
        expect((await emit(host.socket, LobbyEvents.Start, {})).ok).toBe(true);

        const closed = new Promise((resolve) => host.socket.on('disconnect', resolve));
        expect((await api('/auth/logout', { method: 'POST', token: host.token })).status).toBe(204);
        await closed;
        expect(await users.findById(host.id)).toBeNull();
        expect((await api('/auth/me', { token: host.token })).status).toBe(401);

        // The game goes on for the other player, who is now the host.
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(friend.lobby).toMatchObject({ status: 'inGame', host: { id: friend.id } });
        friend.socket.disconnect();
    });

    it('keeps the account of a guest who created one, and of regular players', async () => {
        const guest = (await api<AuthResponse>('/auth/guest', { method: 'POST', body: {} })).body;
        await api('/auth/upgrade', { method: 'POST', token: guest.token, body: { username: 'keeper', password: 'password1' } });
        expect((await api('/auth/logout', { method: 'POST', token: guest.token })).status).toBe(204);
        const login = await api<AuthResponse>('/auth/login', { method: 'POST', body: { username: 'keeper', password: 'password1' } });
        expect(login.body.user.id).toBe(guest.user.id);
    });

    it('does not let anyone register a guest-style username', async () => {
        const response = await api('/auth/register', { method: 'POST', body: { username: 'guest_abc', password: 'password1' } });
        expect(response.status).toBe(400);
    });
});
