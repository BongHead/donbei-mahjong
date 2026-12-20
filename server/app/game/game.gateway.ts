import { GameSocketEvents } from '@common/socket-events/game-events.js';
import type { Ack, GameActionRequest, GameIdRequest } from '@common/socket-events/payloads.js';
import { SOCKET_CORS, type SocketData } from '@app/realtime/realtime.gateway.js';
import { respond } from '@app/shared/ws-response.js';
import { BadRequestException } from '@nestjs/common';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import { GameManager } from './game-manager.service.js';

@WebSocketGateway({ cors: SOCKET_CORS })
export class GameGateway {
    constructor(private readonly games: GameManager) {}

    @SubscribeMessage(GameSocketEvents.Action)
    async action(@ConnectedSocket() socket: Socket, @MessageBody() body: GameActionRequest): Promise<Ack> {
        return respond(() => {
            if (!body || typeof body.gameId !== 'string' || typeof body.version !== 'number' || typeof body.action?.type !== 'string') {
                throw new BadRequestException('Malformed action');
            }
            this.games.act(userIdOf(socket), body.gameId, body.version, body.action);
            return {};
        });
    }

    @SubscribeMessage(GameSocketEvents.Resync)
    async resync(@ConnectedSocket() socket: Socket, @MessageBody() body: GameIdRequest): Promise<Ack> {
        return respond(() => {
            this.games.resync(userIdOf(socket), String(body?.gameId));
            return {};
        });
    }

    @SubscribeMessage(GameSocketEvents.Away)
    async away(@ConnectedSocket() socket: Socket, @MessageBody() body: GameIdRequest): Promise<Ack> {
        return respond(() => {
            this.games.away(userIdOf(socket), String(body?.gameId));
            return {};
        });
    }

    @SubscribeMessage(GameSocketEvents.Ready)
    async ready(@ConnectedSocket() socket: Socket, @MessageBody() body: GameIdRequest): Promise<Ack> {
        return respond(() => {
            this.games.readyNext(userIdOf(socket), String(body?.gameId));
            return {};
        });
    }
}

function userIdOf(socket: Socket): string {
    return (socket.data as SocketData).userId;
}
