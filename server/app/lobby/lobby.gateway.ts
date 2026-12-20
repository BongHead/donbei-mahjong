import type { LobbyDetail } from '@common/lobby/lobby.js';
import { LobbyEvents } from '@common/socket-events/lobby-events.js';
import type { Ack, CreateLobbyRequest, JoinLobbyRequest, ReadyRequest, UserIdRequest } from '@common/socket-events/payloads.js';
import { SOCKET_CORS, type SocketData } from '@app/realtime/realtime.gateway.js';
import { respond } from '@app/shared/ws-response.js';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import { LobbyService } from './lobby.service.js';

type LobbyAck = Ack<{ lobby: LobbyDetail }>;

@WebSocketGateway({ cors: SOCKET_CORS })
export class LobbyGateway {
    constructor(private readonly lobbies: LobbyService) {}

    @SubscribeMessage(LobbyEvents.Create)
    create(@ConnectedSocket() socket: Socket, @MessageBody() body: CreateLobbyRequest): Promise<LobbyAck> {
        return respond(async () => ({ lobby: await this.lobbies.create(userIdOf(socket), body) }));
    }

    @SubscribeMessage(LobbyEvents.Join)
    join(@ConnectedSocket() socket: Socket, @MessageBody() body: JoinLobbyRequest): Promise<LobbyAck> {
        return respond(async () => ({ lobby: await this.lobbies.join(userIdOf(socket), body?.code) }));
    }

    @SubscribeMessage(LobbyEvents.Leave)
    leave(@ConnectedSocket() socket: Socket): Promise<Ack> {
        return respond(async () => {
            await this.lobbies.leave(userIdOf(socket));
            return {};
        });
    }

    @SubscribeMessage(LobbyEvents.Ready)
    ready(@ConnectedSocket() socket: Socket, @MessageBody() body: ReadyRequest): Promise<LobbyAck> {
        return respond(async () => ({ lobby: await this.lobbies.setReady(userIdOf(socket), Boolean(body?.ready)) }));
    }

    @SubscribeMessage(LobbyEvents.Kick)
    kick(@ConnectedSocket() socket: Socket, @MessageBody() body: UserIdRequest): Promise<LobbyAck> {
        return respond(async () => ({ lobby: await this.lobbies.kick(userIdOf(socket), String(body?.userId)) }));
    }

    @SubscribeMessage(LobbyEvents.AddBot)
    addBot(@ConnectedSocket() socket: Socket): Promise<LobbyAck> {
        return respond(async () => ({ lobby: await this.lobbies.addBot(userIdOf(socket)) }));
    }

    @SubscribeMessage(LobbyEvents.UpdateSettings)
    updateSettings(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<LobbyAck> {
        return respond(async () => ({ lobby: await this.lobbies.updateSettings(userIdOf(socket), body) }));
    }

    @SubscribeMessage(LobbyEvents.Invite)
    invite(@ConnectedSocket() socket: Socket, @MessageBody() body: UserIdRequest): Promise<Ack> {
        return respond(async () => {
            await this.lobbies.invite(userIdOf(socket), String(body?.userId));
            return {};
        });
    }

    @SubscribeMessage(LobbyEvents.Start)
    start(@ConnectedSocket() socket: Socket): Promise<Ack<{ gameId: string }>> {
        return respond(async () => ({ gameId: await this.lobbies.start(userIdOf(socket)) }));
    }

    @SubscribeMessage(LobbyEvents.WatchList)
    watch(@ConnectedSocket() socket: Socket): Promise<Ack> {
        return respond(() => {
            this.lobbies.watchList(userIdOf(socket), true);
            return {};
        });
    }

    @SubscribeMessage(LobbyEvents.UnwatchList)
    unwatch(@ConnectedSocket() socket: Socket): Promise<Ack> {
        return respond(() => {
            this.lobbies.watchList(userIdOf(socket), false);
            return {};
        });
    }
}

function userIdOf(socket: Socket): string {
    return (socket.data as SocketData).userId;
}
