import type { AuthResponse } from '@common/dto/auth.dto.js';
import type { FriendRequestsResponse, FriendsResponse, MatchHistoryEntry } from '@common/dto/api.dto.js';
import type { PlayerAction } from '@common/game/actions.js';
import type { PlayerView } from '@common/game/player-view.js';
import type { LobbyDetail, LobbySummary } from '@common/lobby/lobby.js';
import type { UserProfile } from '@common/social/user.js';
import { GameSocketEvents } from '@common/socket-events/game-events.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import type { Ack, GameViewMessage } from '@common/socket-events/payloads.js';
import { PresenceEvents } from '@common/socket-events/presence-events.js';
import { AppModule } from '@app/app.module.js';
import { createWall } from '@app/game/engine/wall.js';
import { seededRng } from '@app/game/engine/rng.js';
import { GAME_TIMING, WALL_FACTORY, type GameTiming } from '@app/game/game-config.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';

const FAST: GameTiming = {
    graceMs: 0,
    minClaimWindowMs: 0,
    disconnectedMs: 50,
    handOverMs: 50,
    abandonMs: 60_000,
    botTurnMs: 5,
    botClaimMs: 0,
    autoDiscardMs: 5,
};

interface Player {
    name: string;
    token: string;
    id: string;
    socket: Socket;
    views: PlayerView[];
}

describe('full game flow (e2e)', () => {
    let app: INestApplication;
    let baseUrl: string;
    const players: Player[] = [];

    const api = async <T>(path: string, init: { method?: string; token?: string; body?: unknown } = {}): Promise<{ status: number; body: T }> => {
        const response = await fetch(`${baseUrl}/api${path}`, {
            method: init.method ?? 'GET',
            headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
        });
        const text = await response.text();
        return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
    };

    const emit = <T extends object>(socket: Socket, event: string, payload?: unknown): Promise<Ack<T>> =>
        new Promise((resolve) => socket.emit(event, payload ?? {}, resolve));

    const waitFor = async (condition: () => boolean, timeoutMs = 20_000): Promise<void> => {
        const start = Date.now();
        while (!condition()) {
            if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
    };

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(GAME_TIMING)
            .useValue(FAST)
            .overrideProvider(WALL_FACTORY)
            .useValue(
                (
                    (rng) => () =>
                        createWall(rng)
                )(seededRng(2026)),
            )
            .compile();
        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api');
        await app.listen(0);
        baseUrl = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
    });

    afterAll(async () => {
        for (const player of players) player.socket.disconnect();
        await app.close();
    });

    it('registers and signs in, rejecting bad input and duplicate names', async () => {
        expect((await api('/auth/register', { method: 'POST', body: { username: 'x', password: 'password1' } })).status).toBe(400);
        expect((await api('/auth/register', { method: 'POST', body: { username: 'shortpw', password: '123' } })).status).toBe(400);

        for (const name of ['alice', 'bob', 'carol', 'dave']) {
            const { status, body } = await api<AuthResponse>('/auth/register', {
                method: 'POST',
                body: { username: name, password: 'password1', displayName: name.toUpperCase() },
            });
            expect(status).toBe(201);
            const socket = io(baseUrl, { auth: { token: body.token }, transports: ['websocket'] });
            const player: Player = { name, token: body.token, id: body.user.id, socket, views: [] };
            socket.on(GameSocketEvents.View, (message: GameViewMessage) => player.views.push(message.view));
            players.push(player);
        }
        await waitFor(() => players.every((player) => player.socket.connected));

        expect((await api('/auth/register', { method: 'POST', body: { username: 'ALICE', password: 'password1' } })).status).toBe(409);
        expect((await api('/auth/login', { method: 'POST', body: { username: 'alice', password: 'wrong-password' } })).status).toBe(401);
        const login = await api<AuthResponse>('/auth/login', { method: 'POST', body: { username: 'Alice', password: 'password1' } });
        expect(login.status).toBe(200);
        const me = await api<UserProfile>('/auth/me', { token: login.body.token });
        expect(me.body).toMatchObject({ username: 'alice', displayName: 'ALICE' });
        expect((await api('/auth/me', { token: 'nope' })).status).toBe(401);
    });

    it('refuses a socket without a valid token', async () => {
        const socket = io(baseUrl, { auth: { token: 'invalid' }, transports: ['websocket'] });
        const error = await new Promise<Error>((resolve) => socket.on('connect_error', resolve));
        expect(error.message).toBe('unauthorized');
        socket.disconnect();
    });

    it('adds friends with live notifications', async () => {
        const [alice, bob] = players;
        const notified = new Promise((resolve) => bob.socket.once(PresenceEvents.FriendRequest, resolve));
        const sent = await api('/friends/requests', { method: 'POST', token: alice.token, body: { username: 'bob' } });
        expect(sent.status).toBe(201);
        await notified;

        const requests = await api<FriendRequestsResponse>('/friends/requests', { token: bob.token });
        expect(requests.body.incoming.map((request) => request.from.username)).toEqual(['alice']);
        const accepted = await api(`/friends/requests/${requests.body.incoming[0].id}/accept`, { method: 'POST', token: bob.token });
        expect(accepted.status).toBe(200);

        const friends = await api<FriendsResponse>('/friends', { token: alice.token });
        expect(friends.body.friends).toEqual([expect.objectContaining({ user: expect.objectContaining({ username: 'bob' }), presence: 'online' })]);
        expect((await api('/friends/requests', { method: 'POST', token: alice.token, body: { username: 'bob' } })).status).toBe(409);
        expect((await api('/friends/requests', { method: 'POST', token: alice.token, body: { username: 'alice' } })).status).toBe(400);
    });

    it('creates a lobby, lists it, joins by code, readies up and starts a game', async () => {
        const [alice, bob, carol, dave] = players;
        const created = await emit<{ lobby: LobbyDetail }>(alice.socket, LobbyEvents.Create, {
            name: 'Test table',
            visibility: 'public',
            settings: { handsPerMatch: 2 },
        });
        if (!created.ok) throw new Error(created.error);
        const { code } = created.lobby;

        const list = await api<LobbySummary[]>('/lobbies', { token: carol.token });
        expect(list.body.map((lobby) => lobby.code)).toContain(code);

        for (const player of [bob, carol, dave]) {
            const joined = await emit<{ lobby: LobbyDetail }>(player.socket, LobbyEvents.Join, { code });
            expect(joined.ok).toBe(true);
        }
        const erin = await api<AuthResponse>('/auth/register', { method: 'POST', body: { username: 'erin', password: 'password1' } });
        const erinSocket = io(baseUrl, { auth: { token: erin.body.token }, transports: ['websocket'] });
        expect(await emit(erinSocket, LobbyEvents.Join, { code })).toEqual({ ok: false, error: 'That lobby is full' });
        erinSocket.disconnect();

        const tooEarly = await emit(alice.socket, LobbyEvents.Start);
        expect(tooEarly).toEqual({ ok: false, error: 'Everyone has to be ready first' });

        for (const player of [bob, carol, dave]) expect((await emit(player.socket, LobbyEvents.Ready, { ready: true })).ok).toBe(true);
        const started = new Promise<{ gameId: string }>((resolve) => dave.socket.once(GameSocketEvents.Started, resolve));
        const start = await emit<{ gameId: string }>(alice.socket, LobbyEvents.Start);
        if (!start.ok) throw new Error(start.error);
        expect((await started).gameId).toBe(start.gameId);

        const current = await api<{ gameId: string | null }>('/games/current', { token: bob.token });
        expect(current.body.gameId).toBe(start.gameId);
        await waitFor(() => players.every((player) => player.views.length > 0));
        const firstViews = players.map((player) => player.views[player.views.length - 1]);
        expect(new Set(firstViews.map((view) => view.mySeat)).size).toBe(4);
        expect(firstViews.every((view) => view.phase === 'turn' && view.handNumber === 1)).toBe(true);
    });

    it('plays the whole match through the gateway and records it', async () => {
        const gameId = players[0].views[players[0].views.length - 1].gameId;
        const handled = new Map<Player, number>();

        const choose = (view: PlayerView): PlayerAction | null => {
            const has = (type: string) => view.legalActions.find((action) => action.type === type);
            if (has('hu')) return { type: 'hu' };
            if (has('pass')) return { type: 'pass' };
            const discard = has('discard');
            if (discard && discard.type === 'discard') return { type: 'discard', tileId: view.myDrawnTile ?? discard.tileIds[0] };
            return null;
        };

        const tick = async (): Promise<void> => {
            await Promise.all(
                players.map(async (player) => {
                    const view = player.views[player.views.length - 1];
                    if (!view || handled.get(player) === view.version) return;
                    handled.set(player, view.version);
                    if (view.phase === 'handOver') {
                        await emit(player.socket, GameSocketEvents.Ready, { gameId });
                        return;
                    }
                    const action = choose(view);
                    if (action) await emit(player.socket, GameSocketEvents.Action, { gameId, version: view.version, action });
                }),
            );
        };

        const stale = await emit(players[0].socket, GameSocketEvents.Action, { gameId, version: -1, action: { type: 'pass' } });
        expect(stale.ok).toBe(false);

        const deadline = Date.now() + 60_000;
        while (!players.every((player) => player.views[player.views.length - 1]?.phase === 'matchOver')) {
            if (Date.now() > deadline) throw new Error('The match did not finish');
            await tick();
            await new Promise((resolve) => setTimeout(resolve, 5));
        }

        const final = players[0].views[players[0].views.length - 1];
        expect(final.history).toHaveLength(2);
        expect(final.matchSummary?.players).toHaveLength(4);
        expect(final.matchSummary?.players.reduce((sum, player) => sum + player.score, 0)).toBe(0);

        const current = await api<{ gameId: string | null }>('/games/current', { token: players[0].token });
        expect(current.body.gameId).toBeNull();

        // The match is saved asynchronously once it ends.
        let history: MatchHistoryEntry[] = [];
        const start = Date.now();
        while (history.length === 0 && Date.now() - start < 2000) {
            history = (await api<MatchHistoryEntry[]>(`/users/${players[0].id}/matches`, { token: players[0].token })).body;
            if (history.length === 0) await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(history).toHaveLength(1);
        expect(history[0].hands).toHaveLength(2);
        let matchesPlayed = 0;
        while (matchesPlayed === 0 && Date.now() - start < 4000) {
            const profile = await api<UserProfile>(`/users/${players[1].id}`, { token: players[0].token });
            matchesPlayed = profile.body.stats.matchesPlayed;
            if (matchesPlayed === 0) await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(matchesPlayed).toBe(1);
    });
});
