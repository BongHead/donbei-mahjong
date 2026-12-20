import type { AuthResponse } from '@common/dto/auth.dto.js';
import type { PlayerView } from '@common/game/player-view.js';
import type { LobbyDetail, LobbySummary } from '@common/lobby/lobby.js';
import { GameSocketEvents } from '@common/socket-events/game-events.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import type { Ack, GameViewMessage } from '@common/socket-events/payloads.js';
import { AppModule } from '@app/app.module.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';

describe('lobby settings (e2e)', () => {
    let app: INestApplication;
    let baseUrl: string;
    const sockets: Socket[] = [];
    const tokens: string[] = [];
    const views: (PlayerView | undefined)[] = [];

    const emit = <T extends object>(socket: Socket, event: string, payload?: unknown): Promise<Ack<T>> =>
        new Promise((resolve) => socket.emit(event, payload ?? {}, resolve));

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api');
        await app.listen(0);
        baseUrl = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
        for (let i = 0; i < 4; i++) {
            const response = await fetch(`${baseUrl}/api/auth/guest`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{}',
            });
            const { token } = (await response.json()) as AuthResponse;
            const socket = io(baseUrl, { auth: { token }, transports: ['websocket'] });
            socket.on(GameSocketEvents.View, (message: GameViewMessage) => (views[i] = message.view));
            tokens.push(token);
            sockets.push(socket);
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
    });

    afterAll(async () => {
        for (const socket of sockets) socket.disconnect();
        await app.close();
    });

    it('creates a lobby with no time limit and custom house rules', async () => {
        const created = await emit<{ lobby: LobbyDetail }>(sockets[0], LobbyEvents.Create, {
            name: 'Relaxed table',
            visibility: 'public',
            settings: { handsPerMatch: 4, discardSeconds: null, claimSeconds: null, rules: { discardPayment: 'allPay', maxFan: 6 } },
        });
        if (!created.ok) throw new Error(created.error);
        expect(created.lobby.settings).toMatchObject({ handsPerMatch: 4, discardSeconds: null, claimSeconds: null });
        expect(created.lobby.settings.rules).toMatchObject({ discardPayment: 'allPay', maxFan: 6, allowRobKong: true });

        const list = (await (await fetch(`${baseUrl}/api/lobbies`, { headers: { Authorization: `Bearer ${tokens[1]}` } })).json()) as LobbySummary[];
        expect(list[0].settings.discardSeconds).toBeNull();

        for (const socket of sockets.slice(1)) expect((await emit(socket, LobbyEvents.Join, { code: created.lobby.code })).ok).toBe(true);
    });

    it('rejects invalid settings', async () => {
        expect(await emit(sockets[0], LobbyEvents.UpdateSettings, { discardSeconds: 1 })).toEqual({
            ok: false,
            error: 'discardSeconds must be a whole number from 5 to 300',
        });
        expect((await emit(sockets[0], LobbyEvents.UpdateSettings, { rules: { discardPayment: 'nobody' } })).ok).toBe(false);
    });

    it('lets only the host change settings, and clears everyone’s ready check', async () => {
        for (const socket of sockets.slice(1)) await emit(socket, LobbyEvents.Ready, { ready: true });
        expect(await emit(sockets[1], LobbyEvents.UpdateSettings, { handsPerMatch: 1 })).toEqual({ ok: false, error: 'Only the host can do that' });

        const updated = await emit<{ lobby: LobbyDetail }>(sockets[0], LobbyEvents.UpdateSettings, {
            handsPerMatch: 1,
            rules: { requireTing: true },
        });
        if (!updated.ok) throw new Error(updated.error);
        expect(updated.lobby.settings).toMatchObject({ handsPerMatch: 1, discardSeconds: null });
        expect(updated.lobby.settings.rules).toMatchObject({ requireTing: true, discardPayment: 'allPay' });
        expect(updated.lobby.seats.map((seat) => seat.ready)).toEqual([false, false, false, false]);
    });

    it('starts a game that uses the lobby’s rules and has no countdown', async () => {
        for (const socket of sockets.slice(1)) await emit(socket, LobbyEvents.Ready, { ready: true });
        const started = await emit<{ gameId: string }>(sockets[0], LobbyEvents.Start);
        expect(started.ok).toBe(true);
        const deadline = Date.now() + 2000;
        while (views.filter(Boolean).length < 4 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));

        const view = views[0] as PlayerView;
        expect(view.handsPerMatch).toBe(1);
        expect(view.rules).toMatchObject({ requireTing: true, discardPayment: 'allPay', maxFan: 6 });
        expect(view.deadline).toBeNull();
        expect(await emit(sockets[0], LobbyEvents.UpdateSettings, { handsPerMatch: 2 })).toEqual({
            ok: false,
            error: 'Settings can’t change during a game',
        });
    });
});
