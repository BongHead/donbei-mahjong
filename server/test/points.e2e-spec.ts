import type { AuthResponse } from '@common/dto/auth.dto.js';
import type { PlayerAction } from '@common/game/actions.js';
import type { PlayerView } from '@common/game/player-view.js';
import type { LobbyDetail } from '@common/lobby/lobby.js';
import { GameSocketEvents } from '@common/socket-events/game-events.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import type { Ack, GameViewMessage } from '@common/socket-events/payloads.js';
import { AppModule } from '@app/app.module.js';
import { parseKinds } from '@app/game/engine/notation.js';
import { seededRng } from '@app/game/engine/rng.js';
import { FILLER } from '@app/game/engine/testing/round-builder.js';
import { createRiggedWall } from '@app/game/engine/wall.js';
import { WALL_FACTORY } from '@app/game/game-config.js';
import { MATCH_REPOSITORY } from '@app/persistence/repositories.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';

/** Every hand, the dealer can lay the three dragons and win on the spot. */
const dealerWinsWall = () => createRiggedWall(parseKinds(`567z 111w 456t 789b 5b ${FILLER[1]} ${FILLER[2]} ${FILLER[3]} 5b`), [], seededRng(1));

describe('points (e2e)', () => {
    let app: INestApplication;
    let baseUrl: string;
    const players: { id: string; socket: Socket; view?: PlayerView; lobby?: LobbyDetail }[] = [];

    const emit = <T extends object>(socket: Socket, event: string, payload?: unknown): Promise<Ack<T>> =>
        new Promise((resolve) => socket.emit(event, payload ?? {}, resolve));

    const waitFor = async (condition: () => boolean, timeoutMs = 5000): Promise<void> => {
        const start = Date.now();
        while (!condition()) {
            if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
    };

    /** Points in the lobby by user id, as `viewer` sees them. */
    const lobbyPoints = (viewer = 0) => new Map(players[viewer].lobby?.seats.map((seat) => [seat.user?.id, seat.points]));

    /** Everyone readies up, the host starts, and the dealer wins. Returns the view from the final screen. */
    const playMatch = async (): Promise<PlayerView> => {
        for (const player of players) player.view = undefined;
        for (const { socket } of players.slice(1)) expect((await emit(socket, LobbyEvents.Ready, { ready: true })).ok).toBe(true);
        expect((await emit(players[0].socket, LobbyEvents.Start)).ok).toBe(true);
        await waitFor(() => players.every((player) => player.view));

        const dealer = players.find((player) => player.view?.mySeat === player.view?.dealerSeat)!;
        const act = async (action: PlayerAction) => {
            const view = dealer.view!;
            const ack = await emit(dealer.socket, GameSocketEvents.Action, { gameId: view.gameId, version: view.version, action });
            expect(ack).toMatchObject({ ok: true });
            await waitFor(() => dealer.view!.version > view.version);
        };
        await act({ type: 'specialSet', set: 'dragons' });
        await act({ type: 'hu' });
        await waitFor(() => players.every((player) => player.view?.phase === 'matchOver' && player.lobby?.gameId === null));
        return players[0].view!;
    };

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(WALL_FACTORY)
            .useValue(dealerWinsWall)
            // A database that never answers: the lobby has to reopen after a match without waiting for it.
            .overrideProvider(MATCH_REPOSITORY)
            .useValue({ save: () => new Promise(() => undefined) })
            .compile();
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
            const { token, user } = (await response.json()) as AuthResponse;
            const socket = io(baseUrl, { auth: { token }, transports: ['websocket'] });
            const player: (typeof players)[number] = { id: user.id, socket };
            socket.on(GameSocketEvents.View, (message: GameViewMessage) => (player.view = message.view));
            socket.on(LobbyEvents.State, (lobby: LobbyDetail) => (player.lobby = lobby));
            players.push(player);
        }
        await waitFor(() => players.every((player) => player.socket.connected));

        const created = await emit<{ lobby: LobbyDetail }>(players[0].socket, LobbyEvents.Create, {
            name: 'High rollers',
            visibility: 'private',
            settings: { handsPerMatch: 1, startingPoints: 500 },
        });
        if (!created.ok) throw new Error(created.error);
        for (const { socket } of players.slice(1)) await emit(socket, LobbyEvents.Join, { code: created.lobby.code });
    });

    afterAll(async () => {
        for (const { socket } of players) socket.disconnect();
        await app.close();
    });

    it('gives everyone the lobby’s starting points', async () => {
        await waitFor(() => lobbyPoints().size === 4);
        expect([...lobbyPoints().values()]).toEqual([500, 500, 500, 500]);
    });

    it('moves the payments between players, and keeps the totals for the next match', async () => {
        const expected = new Map(players.map((player) => [player.id, 500]));
        for (let match = 1; match <= 2; match++) {
            const view = await playMatch();
            expect(view.lastResult?.scoreChanges.some((change) => change > 0)).toBe(true);
            view.seats.forEach((seat, index) => {
                expected.set(seat.userId, expected.get(seat.userId)! + view.lastResult!.scoreChanges[index]);
                expect(seat.points).toBe(expected.get(seat.userId));
            });
            for (const player of view.matchSummary!.players) expect(player.points).toBe(expected.get(player.userId));
            expect(lobbyPoints()).toEqual(expected);
            expect([...expected.values()].reduce((sum, points) => sum + points, 0)).toBe(2000);
        }
    });

    it('remembers a player’s points when they leave and rejoin, but not in another lobby', async () => {
        const { id, socket, lobby } = players[3];
        const before = lobbyPoints().get(id);
        expect(before).not.toBe(500);
        await emit(socket, LobbyEvents.Leave);

        const other = await emit<{ lobby: LobbyDetail }>(socket, LobbyEvents.Create, { name: 'Elsewhere', visibility: 'private' });
        if (!other.ok) throw new Error(other.error);
        expect(other.lobby.seats[0].points).toBe(1000);

        const rejoined = await emit<{ lobby: LobbyDetail }>(socket, LobbyEvents.Join, { code: lobby!.code });
        if (!rejoined.ok) throw new Error(rejoined.error);
        expect(rejoined.lobby.seats.find((seat) => seat.user?.id === id)?.points).toBe(before);
    });

    it('keeps points when other settings change, and restarts them with a new starting amount', async () => {
        const before = lobbyPoints();
        const kept = await emit<{ lobby: LobbyDetail }>(players[0].socket, LobbyEvents.UpdateSettings, { handsPerMatch: 2, startingPoints: 500 });
        if (!kept.ok) throw new Error(kept.error);
        expect(new Map(kept.lobby.seats.map((seat) => [seat.user?.id, seat.points]))).toEqual(before);

        const reset = await emit<{ lobby: LobbyDetail }>(players[0].socket, LobbyEvents.UpdateSettings, { startingPoints: 2000 });
        if (!reset.ok) throw new Error(reset.error);
        expect(reset.lobby.seats.map((seat) => seat.points)).toEqual([2000, 2000, 2000, 2000]);
    });

    it('ends the match when players run out of points, and starts over in the next one', async () => {
        await emit(players[0].socket, LobbyEvents.UpdateSettings, { handsPerMatch: 8, startingPoints: 10 });
        for (let match = 1; match <= 2; match++) {
            const view = await playMatch();
            expect(view.history).toHaveLength(1);
            expect(view.seats.map((seat) => seat.points).sort((a, b) => a - b)).toEqual([0, 0, 0, 40]);
            expect([...lobbyPoints().values()]).toEqual([10, 10, 10, 10]);
        }
    });
});
