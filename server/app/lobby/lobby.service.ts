import { DEFAULT_LOBBY_SETTINGS, type LobbySettings } from '@common/lobby/lobby-settings.js';
import { parseLobbySettings } from './lobby-settings.js';
import type { LobbyDetail, LobbyStatus, LobbySummary, LobbyVisibility, SeatInfo } from '@common/lobby/lobby.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import { GameSocketEvents } from '@common/socket-events/game-events.js';
import type { CreateLobbyRequest, LobbyInviteMessage } from '@common/socket-events/payloads.js';
import { GameManager } from '@app/game/game-manager.service.js';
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
    seats: (string | null)[];
    ready: boolean[];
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
    }

    lobbyOf(userId: string): { id: string; code: string; visibility: LobbyVisibility } | null {
        const lobby = this.lobbyForUser(userId);
        return lobby ? { id: lobby.id, code: lobby.code, visibility: lobby.visibility } : null;
    }

    async create(userId: string, request: CreateLobbyRequest): Promise<LobbyDetail> {
        this.assertNotInGame(userId);
        const name = typeof request?.name === 'string' ? request.name.trim().slice(0, NAME_MAX_LENGTH) : '';
        if (!name) throw new BadRequestException('Give the lobby a name');
        if (!['public', 'friends', 'private'].includes(request.visibility)) throw new BadRequestException('Unknown visibility');
        await this.leaveIfInLobby(userId);

        const lobby: Lobby = {
            id: randomUUID(),
            code: this.newCode(),
            name,
            hostId: userId,
            visibility: request.visibility,
            seats: [userId, null, null, null],
            ready: [false, false, false, false],
            settings: parseLobbySettings(request.settings, DEFAULT_LOBBY_SETTINGS),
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
        this.assertNotInGame(userId);
        const lobby = this.byCode(code);
        if (lobby.seats.includes(userId)) return this.detail(lobby);
        if (lobby.gameId) throw new ConflictException('That lobby is already playing');
        const free = lobby.seats.indexOf(null);
        if (free === -1) throw new ConflictException('That lobby is full');
        if (lobby.visibility === 'friends' && !(await this.friends.areFriends(userId, lobby.hostId))) {
            throw new ForbiddenException('Only friends of the host can join this lobby');
        }
        await this.leaveIfInLobby(userId);
        lobby.seats[free] = userId;
        lobby.ready[free] = false;
        this.enter(userId, lobby);
        await this.changed(lobby);
        return this.detail(lobby);
    }

    async leave(userId: string): Promise<void> {
        const lobby = this.lobbyForUser(userId);
        if (!lobby) return;
        if (lobby.gameId) throw new ConflictException('You can’t leave during a game');
        await this.removeMember(lobby, userId);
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
        await this.removeMember(lobby, targetId);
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

    /** The host starts the game once all 4 seats are filled and the other 3 players are ready. */
    async start(hostId: string): Promise<string> {
        const lobby = this.requireHostedLobby(hostId);
        if (lobby.gameId) throw new ConflictException('The game has already started');
        if (lobby.seats.some((seat) => seat === null)) throw new ConflictException('A game needs 4 players');
        const notReady = lobby.seats.some((member, seat) => member !== hostId && !lobby.ready[seat]);
        if (notReady) throw new ConflictException('Everyone has to be ready first');

        const members = await this.users.findManyByIds(lobby.seats as string[]);
        const session = this.games.createGame({
            lobbyId: lobby.id,
            players: members.map((member) => ({ userId: member.id, displayName: member.displayName, points: this.pointsOf(lobby, member.id) })),
            settings: lobby.settings,
        });
        lobby.gameId = session.id;
        this.realtime.emitToRoom(lobbyRoom(lobby.id), GameSocketEvents.Started, { gameId: session.id });
        await this.changed(lobby);
        return session.id;
    }

    /** Lobbies the user may see in the browser: public ones, and ones a friend is in. Not started, not full. */
    async listVisible(userId: string): Promise<LobbySummary[]> {
        const friendIds = new Set(
            (await this.friends.listFriendships(userId)).flatMap((friendship) => friendship.userIds).filter((id) => id !== userId),
        );
        const visible = [...this.lobbies.values()].filter((lobby) => {
            if (lobby.gameId) return false;
            if (lobby.visibility === 'public') return true;
            if (lobby.visibility === 'friends') return friendIds.has(lobby.hostId) || lobby.seats.includes(userId);
            return lobby.seats.includes(userId);
        });
        visible.sort((a, b) => b.createdAt - a.createdAt);
        return Promise.all(visible.map((lobby) => this.summary(lobby)));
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

    private enter(userId: string, lobby: Lobby): void {
        this.lobbyByUser.set(userId, lobby.id);
        this.realtime.joinRoom(userId, lobbyRoom(lobby.id));
        this.events.emit({ type: 'statusChanged', userId });
    }

    private async removeMember(lobby: Lobby, userId: string): Promise<void> {
        const seat = lobby.seats.indexOf(userId);
        if (seat === -1) return;
        lobby.seats[seat] = null;
        lobby.ready[seat] = false;
        this.lobbyByUser.delete(userId);
        this.realtime.leaveRoom(userId, lobbyRoom(lobby.id));
        this.clearLeaveTimer(userId);
        this.events.emit({ type: 'statusChanged', userId });

        const remaining = lobby.seats.filter((member): member is string => member !== null);
        if (remaining.length === 0) {
            this.lobbies.delete(lobby.id);
            this.realtime.emitToRoom(LIST_ROOM, LobbyEvents.ListChanged);
            return;
        }
        if (lobby.hostId === userId) {
            lobby.hostId = remaining[0];
            lobby.ready[lobby.seats.indexOf(remaining[0])] = false;
        }
        await this.changed(lobby);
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
        for (const member of lobby.seats) {
            if (member && !this.realtime.isOnline(member)) await this.removeMember(lobby, member);
        }
        if (this.lobbies.has(lobbyId)) await this.changed(lobby);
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
        const members = await this.users.findManyByIds(lobby.seats.filter((seat): seat is string => seat !== null));
        const seats = lobby.seats.map((userId, index): SeatInfo => {
            const member = members.find((user) => user.id === userId);
            return {
                user: member ? toPublicUser(member) : null,
                ready: lobby.ready[index],
                points: member ? this.pointsOf(lobby, member.id) : null,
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

    private assertNotInGame(userId: string): void {
        if (this.games.gameIdFor(userId)) throw new ConflictException('Finish your current game first');
    }
}
