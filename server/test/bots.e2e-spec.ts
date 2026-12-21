import type { AuthResponse } from '@common/dto/auth.dto.js';
import type { PlayerView } from '@common/game/player-view.js';
import type { LobbyDetail, LobbyListEntry } from '@common/lobby/lobby.js';
import { GameSocketEvents } from '@common/socket-events/game-events.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import type { Ack, GameViewMessage } from '@common/socket-events/payloads.js';
import { AppModule } from '@app/app.module.js';
import { GAME_TIMING, type GameTiming } from '@app/game/game-config.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';

const FAST: GameTiming = {
    graceMs: 0,
    minClaimWindowMs: 5,
    disconnectedMs: 30,
    handOverMs: 60_000,
    abandonMs: 60_000,
    botTurnMs: 5,
    botClaimMs: 0,
    autoDiscardMs: 5,
};

interface Player {
    id: string;
    token: string;
    socket: Socket;
    view?: PlayerView;
}

describe('bots and rejoining (e2e)', () => {
    let app: INestApplication;
    let baseUrl: string;
    let ann: Player;
    let ben: Player;
    let code: string;

    const emit = <T extends object>(player: Player, event: string, payload?: unknown): Promise<Ack<T>> =>
        new Promise((resolve) => player.socket.emit(event, payload ?? {}, resolve));
    const lobbyOf = async (player: Player, event: string, payload?: unknown): Promise<LobbyDetail> => {
        const ack = await emit<{ lobby: LobbyDetail }>(player, event, payload);
        if (!ack.ok) throw new Error(ack.error);
        return ack.lobby;
    };
    const waitFor = async (condition: () => boolean, timeoutMs = 10_000): Promise<void> => {
        const start = Date.now();
        while (!condition()) {
            if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
            await new Promise((resolve) => setTimeout(resolve, 5));
        }
    };
    const listFor = async ({ token }: Player): Promise<LobbyListEntry[]> =>
        (await (await fetch(`${baseUrl}/api/lobbies`, { headers: { Authorization: `Bearer ${token}` } })).json()) as LobbyListEntry[];

    const connect = async (player: Player): Promise<void> => {
        player.socket = io(baseUrl, { auth: { token: player.token }, transports: ['websocket'], forceNew: true });
        player.socket.on(GameSocketEvents.View, (message: GameViewMessage) => (player.view = message.view));
        await waitFor(() => player.socket.connected);
        await new Promise((resolve) => setTimeout(resolve, 50));
    };
    const newPlayer = async (displayName: string): Promise<Player> => {
        const response = await fetch(`${baseUrl}/api/auth/guest`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName }),
        });
        const { token, user } = (await response.json()) as AuthResponse;
        const player = { id: user.id, token } as Player;
        await connect(player);
        return player;
    };
    const seatOf = (viewer: Player, player: Player) => viewer.view!.seats.find((seat) => seat.userId === player.id)!;

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(GAME_TIMING)
            .useValue(FAST)
            .compile();
        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api');
        await app.listen(0);
        baseUrl = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
        ann = await newPlayer('Ann');
        ben = await newPlayer('Ben');
        const settings = { handsPerMatch: 1, discardSeconds: null, claimSeconds: null };
        code = (await lobbyOf(ann, LobbyEvents.Create, { name: 'With bots', visibility: 'private', settings })).code;
        await lobbyOf(ben, LobbyEvents.Join, { code });
    });

    afterAll(async () => {
        ann.socket.disconnect();
        ben.socket.disconnect();
        await app.close();
    });

    it('lets only the host add and remove bots, which are always ready', async () => {
        expect(await emit(ben, LobbyEvents.AddBot)).toEqual({ ok: false, error: 'Only the host can do that' });
        await lobbyOf(ann, LobbyEvents.AddBot);
        const full = await lobbyOf(ann, LobbyEvents.AddBot);
        const bots = full.seats.filter((seat) => seat.isBot);
        expect(bots).toHaveLength(2);
        expect(bots.every((seat) => seat.ready && seat.points === 1000)).toBe(true);
        expect(new Set(bots.map((seat) => seat.user?.displayName)).size).toBe(2);
        expect(await emit(ann, LobbyEvents.AddBot)).toEqual({ ok: false, error: 'That lobby is full' });

        const removed = await lobbyOf(ann, LobbyEvents.Kick, { userId: bots[0].user?.id });
        expect(removed.seats.filter((seat) => seat.isBot)).toHaveLength(1);
        await lobbyOf(ann, LobbyEvents.AddBot);
    });

    it('starts a game with two people and two bots', async () => {
        await emit(ben, LobbyEvents.Ready, { ready: true });
        expect((await emit(ann, LobbyEvents.Start)).ok).toBe(true);
        await waitFor(() => !!ann.view && !!ben.view);
        expect(ann.view!.seats.filter((seat) => seat.isBot)).toHaveLength(2);
    });

    it('hands a disconnected player’s seat to a bot, and shows them the lobby to rejoin', async () => {
        ben.socket.disconnect();
        await waitFor(() => !seatOf(ann, ben).connected);

        await connect(ben);
        // Being online again isn't enough: the bot plays until Ben is back at the table.
        expect(seatOf(ann, ben).connected).toBe(false);
        expect(await listFor(ben)).toEqual([expect.objectContaining({ code, rejoin: true, status: 'inGame' })]);

        const lobby = await lobbyOf(ben, LobbyEvents.Join, { code });
        expect((await emit(ben, GameSocketEvents.Resync, { gameId: lobby.gameId })).ok).toBe(true);
        await waitFor(() => seatOf(ann, ben).connected);
    });

    it('lets a player leave during a game and come back, but nobody else', async () => {
        const { gameId } = ben.view!;
        expect((await emit(ben, LobbyEvents.Leave)).ok).toBe(true);
        await waitFor(() => !seatOf(ann, ben).connected);
        expect((await emit(ben, GameSocketEvents.Resync, { gameId })).ok).toBe(false);

        const stranger = await newPlayer('Stranger');
        expect(await listFor(stranger)).toEqual([]);
        expect(await emit(stranger, LobbyEvents.Join, { code })).toEqual({ ok: false, error: 'That lobby is already playing' });
        stranger.socket.disconnect();

        expect((await listFor(ben))[0]).toMatchObject({ code, rejoin: true });
        expect((await lobbyOf(ben, LobbyEvents.Join, { code })).gameId).toBe(gameId);
        expect((await emit(ben, GameSocketEvents.Resync, { gameId })).ok).toBe(true);
        await waitFor(() => seatOf(ann, ben).connected);
    });

    it('finishes the match with bots while everyone is away, and keeps the lobby for them', { timeout: 30_000 }, async () => {
        const { gameId } = ann.view!;
        await emit(ann, LobbyEvents.Leave);
        // Ben only closes the table page, so he still gets the views.
        await emit(ben, GameSocketEvents.Away, { gameId });
        await waitFor(() => ben.view?.phase === 'matchOver', 25_000);
        const final = ben.view!;
        expect(final.matchSummary!.players.reduce((sum, player) => sum + player.score, 0)).toBe(0);

        expect((await listFor(ann))[0]).toMatchObject({ code, rejoin: true, status: 'open' });
        const lobby = await lobbyOf(ann, LobbyEvents.Join, { code });
        expect(lobby.host.id).toBe(ben.id);
        expect(lobby.seats.find((seat) => seat.user?.id === ann.id)?.points).toBe(seatOf(ben, ann).points);
    });

    it('does not offer a lobby again to a player who was kicked', async () => {
        await lobbyOf(ben, LobbyEvents.Kick, { userId: ann.id });
        expect(await listFor(ann)).toEqual([]);
    });

    it('closes the lobby and its game as soon as only bots are left', async () => {
        await lobbyOf(ben, LobbyEvents.AddBot);
        ben.view = undefined;
        expect((await emit(ben, LobbyEvents.Start)).ok).toBe(true);
        await waitFor(() => !!ben.view);
        const { gameId } = ben.view!;

        await emit(ben, LobbyEvents.Leave);
        expect(await listFor(ben)).toEqual([]);
        expect(await emit(ben, LobbyEvents.Join, { code })).toEqual({ ok: false, error: 'No lobby with that code' });
        const { version } = ben.view!;
        await new Promise((resolve) => setTimeout(resolve, 100));
        // The bots stopped playing.
        expect(ben.view!.version).toBe(version);
        expect(ben.view!.gameId).toBe(gameId);
    });

    it('keeps the lobby open for a player who is only disconnected', async () => {
        const settings = { handsPerMatch: 8, discardSeconds: null, claimSeconds: null };
        const lobby = await lobbyOf(ben, LobbyEvents.Create, { name: 'Solo', visibility: 'private', settings });
        for (let i = 0; i < 3; i++) await lobbyOf(ben, LobbyEvents.AddBot);
        expect((await emit(ben, LobbyEvents.Start)).ok).toBe(true);
        ben.socket.disconnect();
        await connect(ben);
        expect((await listFor(ben))[0]).toMatchObject({ code: lobby.code, rejoin: true, status: 'inGame' });
        await emit(ben, LobbyEvents.Leave);
    });
});
