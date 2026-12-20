import { DEFAULT_LOBBY_SETTINGS, type LobbySettings } from '@common/lobby/lobby-settings.js';
import { parseLobbySettings } from './lobby-settings.js';
import type { LobbyDetail, LobbyListEntry, LobbyStatus, LobbySummary, LobbyVisibility, SeatInfo } from '@common/lobby/lobby.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import { GameSocketEvents } from '@common/socket-events/game-events.js';
import type { CreateLobbyRequest, LobbyInviteMessage } from '@common/socket-events/payloads.js';
import { GameManager } from '@app/game/game-manager.service.js';
import type { GamePlayer } from '@app/game/game-session.js';
import { FRIEND_REPOSITORY, USER_REPOSITORY, type FriendRepository, type UserRepository } from '@app/persistence/repositories.js';
import { AppEvents } from '@app/realtime/app-events.js';
import { RealtimeService } from '@app/realtime/realtime.service.js';
import { toPublicUser } from '@app/users/user-mapper.js';
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Inject,
    Injectable,
    NotFoundException,
    type OnModuleDestroy,
    type OnModuleInit,
} from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import type { Subscription } from 'rxjs';

export const LOBBY_SEATS = 4;
/** A lobby member who disconnects keeps their seat this long (page reloads, flaky connections). */
const DISCONNECT_GRACE_MS = 20_000;
/** A lobby nobody is in stays this long, so the players who left or lost their connection can come back. */
const EMPTY_LOBBY_TTL_MS = 5 * 60 * 1000;
const BOT_NAMES = ['Lao Wang', 'Cui Hua', 'Da Zhuang', 'Er Ya', 'Tie Zhu', 'Xiao Fang'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const NAME_MAX_LENGTH = 40;
export const LIST_ROOM = 'lobbies';
export const lobbyRoom = (lobbyId: string): string => `lobby:${lobbyId}`;

interface Lobby {
    id: string;
    code: string;
    name: string;
    hostId: string;
    visibility: LobbyVisibility;
    /** User ids and bot ids. */
    seats: (string | null)[];
    ready: boolean[];
    /** Names of the bots in the lobby, by bot id. */
    bots: Map<string, string>;
    /** Players who left or lost their connection (not the ones who were kicked). They can come back. */
    pastMembers: Set<string>;
    /** Runs while no human is in the lobby. */
    closeTimer: ReturnType<typeof setTimeout> | null;
    settings: LobbySettings;
    /**
     * Points by user id, for everyone who has played here. They carry over from match to match, survive leaving and
     * rejoining, and disappear with the lobby. Cleared (back to the starting points) after a player runs out.
     */
    points: Map<string, number>;
    gameId: string | null;
    createdAt: number;
}

/** Lobbies live only in memory: they are runtime state, not stored data. */
@Injectable()
export class LobbyService implements OnModuleInit, OnModuleDestroy {
    private readonly lobbies = new Map<string, Lobby>();
    private readonly lobbyByUser = new Map<string, string>();
    private readonly leaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
    private subscription: Subscription | null = null;

    constructor(
        private readonly realtime: RealtimeService,
        private readonly events: AppEvents,
        private readonly games: GameManager,
        @Inject(USER_REPOSITORY) private readonly users: UserRepository,
        @Inject(FRIEND_REPOSITORY) private readonly friends: FriendRepository,
    ) {}

    onModuleInit(): void {
        this.subscription = this.events.events$.subscribe((event) => {
            if (event.type === 'gameEnded') void this.onGameEnded(event.lobbyId, event.points);
            if (event.type === 'userDisconnected') this.onDisconnected(event.userId);
            if (event.type === 'userConnected') this.onReconnected(event.userId);
        });
    }

    onModuleDestroy(): void {
        this.subscription?.unsubscribe();
        for (const timer of this.leaveTimers.values()) clearTimeout(timer);
        for (const lobby of this.lobbies.values()) if (lobby.closeTimer) clearTimeout(lobby.closeTimer);
    }

    lobbyOf(userId: string): { id: string; code: string; visibility: LobbyVisibility } | null {
        const lobby = this.lobbyForUser(userId);
        return lobby ? { id: lobby.id, code: lobby.code, visibility: lobby.visibility } : null;
    }

    /** Creating or joining a lobby leaves the current one, also during a game (a bot plays on). */
    async create(userId: string, request: CreateLobbyRequest): Promise<LobbyDetail> {
        const name = typeof request?.name === 'string' ? request.name.trim().slice(0, NAME_MAX_LENGTH) : '';
        if (!name) throw new BadRequestException('Give the lobby a name');
        if (!['public', 'friends', 'private'].includes(request.visibility)) throw new BadRequestException('Unknown visibility');
        const settings = parseLobbySettings(request.settings, DEFAULT_LOBBY_SETTINGS);
        await this.leaveIfInLobby(userId);

        const lobby: Lobby = {
            id: randomUUID(),
            code: this.newCode(),
            name,
            hostId: userId,
            visibility: request.visibility,
            seats: [userId, null, null, null],
            ready: [false, false, false, false],
            bots: new Map(),
            pastMembers: new Set(),
            closeTimer: null,
            settings,
            points: new Map(),
            gameId: null,
            createdAt: Date.now(),
        };
        this.lobbies.set(lobby.id, lobby);
        this.enter(userId, lobby);
        await this.changed(lobby);
        return this.detail(lobby);
    }

    async join(userId: string, code: string): Promise<LobbyDetail> {
        const lobby = this.byCode(code);
        if (lobby.seats.includes(userId)) return this.detail(lobby);
        this.freeSeatFor(lobby, userId);
        const returning = lobby.pastMembers.has(userId);
        if (lobby.visibility === 'friends' && !returning && !(await this.friends.areFriends(userId, lobby.hostId))) {
            throw new ForbiddenException('Only friends of the host can join this lobby');
        }
        this.freeSeatFor(lobby, userId);
        await this.leaveIfInLobby(userId);
        // Checked again: someone else may have taken the seat in the meantime.
        const free = this.freeSeatFor(lobby, userId);

        if (this.humansIn(lobby).length === 0) lobby.hostId = userId;
        if (lobby.closeTimer) clearTimeout(lobby.closeTimer);
        lobby.closeTimer = null;
        lobby.seats[free] = userId;
        lobby.ready[free] = false;
        lobby.pastMembers.delete(userId);
        if (lobby.gameId) this.games.rejoin(userId, lobby.gameId);
        this.enter(userId, lobby);
        await this.changed(lobby);
        return this.detail(lobby);
    }

    /** During a game, a bot takes over the player's seat. They can come back with `join`. */
    async leave(userId: string): Promise<void> {
        await this.leaveIfInLobby(userId);
    }

    /** The host fills an empty seat with a bot. */
    async addBot(hostId: string): Promise<LobbyDetail> {
        const lobby = this.requireHostedLobby(hostId);
        if (lobby.gameId) throw new ConflictException('Bots can’t be added during a game');
        const free = this.freeSeatFor(lobby, hostId);
        const used = new Set(lobby.bots.values());
        const names = BOT_NAMES.filter((name) => !used.has(name));
        const id = `bot:${randomUUID()}`;
        lobby.bots.set(id, names[randomInt(names.length)]);
        lobby.seats[free] = id;
        await this.changed(lobby);
        return this.detail(lobby);
    }

    async setReady(userId: string, ready: boolean): Promise<LobbyDetail> {
        const lobby = this.requireLobby(userId);
        lobby.ready[lobby.seats.indexOf(userId)] = Boolean(ready);
        await this.changed(lobby);
        return this.detail(lobby);
    }

    async kick(hostId: string, targetId: string): Promise<LobbyDetail> {
        const lobby = this.requireHostedLobby(hostId);
        if (targetId === hostId || !lobby.seats.includes(targetId)) throw new BadRequestException('That player isn’t in your lobby');
        if (lobby.gameId) throw new ConflictException('Players can’t be removed during a game');
        if (lobby.bots.delete(targetId)) {
            lobby.seats[lobby.seats.indexOf(targetId)] = null;
            lobby.points.delete(targetId);
            await this.changed(lobby);
            return this.detail(lobby);
        }
        await this.removeMember(lobby, targetId, false);
        this.realtime.emitToUser(targetId, LobbyEvents.Kicked, { lobbyName: lobby.name });
        return this.detail(lobby);
    }

    /**
     * The host changes the settings. Everyone's ready check is cleared, since they agreed to the old ones. A new
     * starting amount also restarts everyone's points.
     */
    async updateSettings(hostId: string, input: unknown): Promise<LobbyDetail> {
        const lobby = this.requireHostedLobby(hostId);
        if (lobby.gameId) throw new ConflictException('Settings can’t change during a game');
        const settings = parseLobbySettings(input, lobby.settings);
        if (settings.startingPoints !== lobby.settings.startingPoints) lobby.points.clear();
        lobby.settings = settings;
        lobby.ready = lobby.ready.map(() => false);
        await this.changed(lobby);
        return this.detail(lobby);
    }

    async invite(userId: string, friendId: string): Promise<void> {
        const lobby = this.requireLobby(userId);
        if (!(await this.friends.areFriends(userId, friendId))) throw new ForbiddenException('You can only invite friends');
        const user = await this.users.findById(userId);
        if (!user) throw new NotFoundException('Unknown user');
        const message: LobbyInviteMessage = { from: toPublicUser(user), lobbyCode: lobby.code, lobbyName: lobby.name };
        this.realtime.emitToUser(friendId, LobbyEvents.Invited, message);
    }

    /** The host starts the game once all 4 seats are filled and the other players are ready. Bots always are. */
    async start(hostId: string): Promise<string> {
        const lobby = this.requireHostedLobby(hostId);
        if (lobby.gameId) throw new ConflictException('The game has already started');
        if (lobby.seats.some((seat) => seat === null)) throw new ConflictException('A game needs 4 players');
        const notReady = lobby.seats.some((member, seat) => member !== hostId && !this.isReady(lobby, seat));
        if (notReady) throw new ConflictException('Everyone has to be ready first');

        const members = await this.users.findManyByIds(this.humansIn(lobby));
        const players = lobby.seats
            .filter((id): id is string => id !== null)
            .map((id): GamePlayer => {
                const displayName = lobby.bots.get(id) ?? members.find((member) => member.id === id)?.displayName ?? '?';
                return { userId: id, displayName, points: this.pointsOf(lobby, id), isBot: lobby.bots.has(id) };
            });
        // Someone may have left, or the host may have clicked twice, while the names were loading.
        if (lobby.gameId || players.length !== LOBBY_SEATS) throw new ConflictException('The lobby changed. Try again');
        const session = this.games.createGame({ lobbyId: lobby.id, players, settings: lobby.settings });
        lobby.gameId = session.id;
        this.realtime.emitToRoom(lobbyRoom(lobby.id), GameSocketEvents.Started, { gameId: session.id });
        await this.changed(lobby);
        return session.id;
    }

    /**
     * Lobbies the user may see in the browser: first the ones they can go back to (also while a game is running), then
     * public ones and ones hosted by a friend that haven't started.
     */
    async listVisible(userId: string): Promise<LobbyListEntry[]> {
        const friendIds = new Set(
            (await this.friends.listFriendships(userId)).flatMap((friendship) => friendship.userIds).filter((id) => id !== userId),
        );
        const entries = [...this.lobbies.values()]
            .map((lobby) => ({ lobby, rejoin: this.canRejoin(lobby, userId) }))
            .filter(({ lobby, rejoin }) => {
                if (rejoin) return true;
                if (lobby.gameId || this.humansIn(lobby).length === 0) return false;
                return lobby.visibility === 'public' || (lobby.visibility === 'friends' && friendIds.has(lobby.hostId));
            });
        entries.sort((a, b) => Number(b.rejoin) - Number(a.rejoin) || b.lobby.createdAt - a.lobby.createdAt);
        return Promise.all(entries.map(async ({ lobby, rejoin }) => ({ ...(await this.summary(lobby)), rejoin })));
    }

    async findByCode(code: string): Promise<LobbySummary> {
        return this.summary(this.byCode(code));
    }

    async currentFor(userId: string): Promise<LobbyDetail | null> {
        const lobby = this.lobbyForUser(userId);
        return lobby ? this.detail(lobby) : null;
    }

    watchList(userId: string, watching: boolean): void {
        if (watching) this.realtime.joinRoom(userId, LIST_ROOM);
        else this.realtime.leaveRoom(userId, LIST_ROOM);
    }

    private humansIn(lobby: Lobby): string[] {
        return lobby.seats.filter((id): id is string => id !== null && !lobby.bots.has(id));
    }

    private isReady(lobby: Lobby, seat: number): boolean {
        const id = lobby.seats[seat];
        return id !== null && (lobby.bots.has(id) || lobby.ready[seat]);
    }

    /** The user is in the lobby, or was and there's still room for them. */
    private canRejoin(lobby: Lobby, userId: string): boolean {
        if (lobby.seats.includes(userId)) return true;
        if (!lobby.pastMembers.has(userId)) return false;
        return lobby.gameId ? this.games.hasSeat(userId, lobby.gameId) : lobby.seats.includes(null);
    }

    /** A free seat, or an error saying why the user can't come in. During a game, only its own players can. */
    private freeSeatFor(lobby: Lobby, userId: string): number {
        if (!this.lobbies.has(lobby.id)) throw new NotFoundException('That lobby has closed');
        if (lobby.gameId && !this.games.hasSeat(userId, lobby.gameId)) throw new ConflictException('That lobby is already playing');
        const free = lobby.seats.indexOf(null);
        if (free === -1) throw new ConflictException('That lobby is full');
        return free;
    }

    private enter(userId: string, lobby: Lobby): void {
        this.lobbyByUser.set(userId, lobby.id);
        this.realtime.joinRoom(userId, lobbyRoom(lobby.id));
        this.events.emit({ type: 'statusChanged', userId });
    }

    /** Frees the user's seat. With `canReturn`, the lobby stays in their list so they can rejoin it. */
    private async removeMember(lobby: Lobby, userId: string, canReturn = true): Promise<void> {
        const seat = lobby.seats.indexOf(userId);
        if (seat === -1) return;
        lobby.seats[seat] = null;
        lobby.ready[seat] = false;
        if (canReturn) lobby.pastMembers.add(userId);
        if (lobby.gameId) this.games.leave(userId);
        this.lobbyByUser.delete(userId);
        this.realtime.leaveRoom(userId, lobbyRoom(lobby.id));
        this.clearLeaveTimer(userId);
        this.events.emit({ type: 'statusChanged', userId });

        const remaining = this.humansIn(lobby);
        if (remaining.length === 0) this.closeUnlessRejoined(lobby);
        else if (lobby.hostId === userId) {
            lobby.hostId = remaining[0];
            lobby.ready[lobby.seats.indexOf(remaining[0])] = false;
        }
        await this.changed(lobby);
    }

    /** Nobody is here any more: close the lobby unless someone comes back. A running game has to end first. */
    private closeUnlessRejoined(lobby: Lobby): void {
        if (lobby.gameId || lobby.closeTimer) return;
        lobby.closeTimer = setTimeout(() => {
            this.lobbies.delete(lobby.id);
            this.realtime.emitToRoom(LIST_ROOM, LobbyEvents.ListChanged);
        }, EMPTY_LOBBY_TTL_MS);
    }

    private async leaveIfInLobby(userId: string): Promise<void> {
        const current = this.lobbyForUser(userId);
        if (current) await this.removeMember(current, userId);
    }

    /** A player's points, or the starting amount if they haven't played in this lobby yet. */
    private pointsOf(lobby: Lobby, userId: string): number {
        return lobby.points.get(userId) ?? lobby.settings.startingPoints;
    }

    private async onGameEnded(lobbyId: string, points: Record<string, number>): Promise<void> {
        const lobby = this.lobbies.get(lobbyId);
        if (!lobby) return;
        lobby.gameId = null;
        // Someone ran out: the next match starts over with the starting points for everyone.
        if (Object.values(points).some((amount) => amount <= 0)) lobby.points.clear();
        else for (const [userId, amount] of Object.entries(points)) lobby.points.set(userId, amount);
        lobby.ready = lobby.ready.map(() => false);
        // Players who left while the game was running lose their seat now.
        for (const member of this.humansIn(lobby)) {
            if (!this.realtime.isOnline(member)) await this.removeMember(lobby, member);
        }
        if (this.humansIn(lobby).length === 0) this.closeUnlessRejoined(lobby);
        await this.changed(lobby);
    }

    private onDisconnected(userId: string): void {
        const lobby = this.lobbyForUser(userId);
        if (!lobby || lobby.gameId) return;
        this.clearLeaveTimer(userId);
        this.leaveTimers.set(
            userId,
            setTimeout(() => {
                this.leaveTimers.delete(userId);
                const current = this.lobbyForUser(userId);
                if (current && !current.gameId && !this.realtime.isOnline(userId)) void this.removeMember(current, userId);
            }, DISCONNECT_GRACE_MS),
        );
    }

    private onReconnected(userId: string): void {
        this.clearLeaveTimer(userId);
        const lobby = this.lobbyForUser(userId);
        if (lobby) this.realtime.joinRoom(userId, lobbyRoom(lobby.id));
    }

    private clearLeaveTimer(userId: string): void {
        const timer = this.leaveTimers.get(userId);
        if (timer) clearTimeout(timer);
        this.leaveTimers.delete(userId);
    }

    private async changed(lobby: Lobby): Promise<void> {
        this.realtime.emitToRoom(lobbyRoom(lobby.id), LobbyEvents.State, await this.detail(lobby));
        this.realtime.emitToRoom(LIST_ROOM, LobbyEvents.ListChanged);
    }

    private status(lobby: Lobby): LobbyStatus {
        if (lobby.gameId) return 'inGame';
        return lobby.seats.every((seat) => seat !== null) ? 'full' : 'open';
    }

    private async summary(lobby: Lobby): Promise<LobbySummary> {
        const host = await this.users.findById(lobby.hostId);
        if (!host) throw new NotFoundException('Lobby host not found');
        return {
            id: lobby.id,
            code: lobby.code,
            name: lobby.name,
            host: toPublicUser(host),
            visibility: lobby.visibility,
            playerCount: lobby.seats.filter((seat) => seat !== null).length,
            status: this.status(lobby),
            settings: structuredClone(lobby.settings),
        };
    }

    private async detail(lobby: Lobby): Promise<LobbyDetail> {
        const members = await this.users.findManyByIds(this.humansIn(lobby));
        const seats = lobby.seats.map((id, index): SeatInfo => {
            const botName = id === null ? undefined : lobby.bots.get(id);
            const member = members.find((user) => user.id === id);
            let user = member ? toPublicUser(member) : null;
            if (id !== null && botName !== undefined) user = { id, username: '', displayName: botName, isGuest: false };
            return {
                user,
                isBot: botName !== undefined,
                ready: this.isReady(lobby, index),
                points: user ? this.pointsOf(lobby, user.id) : null,
            };
        }) as LobbyDetail['seats'];
        return { ...(await this.summary(lobby)), seats, gameId: lobby.gameId };
    }

    private newCode(): string {
        for (;;) {
            const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
            if (![...this.lobbies.values()].some((lobby) => lobby.code === code)) return code;
        }
    }

    private byCode(code: string): Lobby {
        const wanted = String(code ?? '')
            .trim()
            .toUpperCase();
        const lobby = [...this.lobbies.values()].find((candidate) => candidate.code === wanted);
        if (!lobby) throw new NotFoundException('No lobby with that code');
        return lobby;
    }

    private lobbyForUser(userId: string): Lobby | undefined {
        const lobbyId = this.lobbyByUser.get(userId);
        return lobbyId ? this.lobbies.get(lobbyId) : undefined;
    }

    private requireLobby(userId: string): Lobby {
        const lobby = this.lobbyForUser(userId);
        if (!lobby) throw new BadRequestException('You are not in a lobby');
        return lobby;
    }

    private requireHostedLobby(userId: string): Lobby {
        const lobby = this.requireLobby(userId);
        if (lobby.hostId !== userId) throw new ForbiddenException('Only the host can do that');
        return lobby;
    }
}
