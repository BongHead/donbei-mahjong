import { AuthService } from '@app/auth/auth.service.js';
import { clientOrigins } from '@app/shared/client-origins.js';
import { Logger } from '@nestjs/common';
import { WebSocketGateway, type OnGatewayConnection, type OnGatewayDisconnect, type OnGatewayInit } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { AppEvents } from './app-events.js';
import { RealtimeService, userRoom } from './realtime.service.js';

export interface SocketData {
    userId: string;
}

export const SOCKET_CORS = { origin: clientOrigins() };

/**
 * Owns the single Socket.IO connection each browser tab opens. The token from `io(url, { auth: { token } })` is
 * checked before any handler runs, so every other gateway can trust `socket.data.userId`.
 */
@WebSocketGateway({ cors: SOCKET_CORS })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
    private readonly logger = new Logger(RealtimeGateway.name);

    constructor(
        private readonly auth: AuthService,
        private readonly realtime: RealtimeService,
        private readonly events: AppEvents,
    ) {}

    afterInit(server: Server): void {
        this.realtime.attach(server);
        server.use((socket, next) => {
            const token: unknown = socket.handshake.auth?.['token'];
            this.auth
                .userForToken(typeof token === 'string' ? token : null)
                .then((user) => {
                    if (!user) return next(new Error('unauthorized'));
                    (socket.data as SocketData).userId = user.id;
                    next();
                })
                // The database didn't answer. Not "unauthorized": that would sign the player out.
                .catch((error: unknown) => {
                    this.logger.error(`Could not check a session: ${String(error)}`);
                    next(new Error('unavailable'));
                });
        });
    }

    async handleConnection(socket: Socket): Promise<void> {
        const { userId } = socket.data as SocketData;
        if (!userId) return;
        await socket.join(userRoom(userId));
        if (this.realtime.addSocket(userId, socket.id)) {
            this.logger.debug(`User ${userId} connected`);
            this.events.emit({ type: 'userConnected', userId });
        }
    }

    handleDisconnect(socket: Socket): void {
        const { userId } = socket.data as SocketData;
        if (!userId) return;
        if (this.realtime.removeSocket(userId, socket.id)) {
            this.logger.debug(`User ${userId} disconnected`);
            this.events.emit({ type: 'userDisconnected', userId });
        }
    }
}
