import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

export const userRoom = (userId: string): string => `user:${userId}`;

/** Holds the Socket.IO server and knows which users are connected. Services send messages through it. */
@Injectable()
export class RealtimeService {
    private server: Server | null = null;
    private readonly socketsByUser = new Map<string, Set<string>>();

    attach(server: Server): void {
        this.server = server;
    }

    /** Returns true when this is the user's first connected socket. */
    addSocket(userId: string, socketId: string): boolean {
        const sockets = this.socketsByUser.get(userId) ?? new Set<string>();
        sockets.add(socketId);
        this.socketsByUser.set(userId, sockets);
        return sockets.size === 1;
    }

    /** Returns true when the user has no sockets left. */
    removeSocket(userId: string, socketId: string): boolean {
        const sockets = this.socketsByUser.get(userId);
        if (!sockets) return false;
        sockets.delete(socketId);
        if (sockets.size > 0) return false;
        this.socketsByUser.delete(userId);
        return true;
    }

    isOnline(userId: string): boolean {
        return this.socketsByUser.has(userId);
    }

    /** Closes every connection of the user. */
    disconnectUser(userId: string): void {
        this.server?.in(userRoom(userId)).disconnectSockets(true);
    }

    emitToUser(userId: string, event: string, payload?: unknown): void {
        this.server?.to(userRoom(userId)).emit(event, payload);
    }

    emitToUsers(userIds: Iterable<string>, event: string, payload?: unknown): void {
        const rooms = [...userIds].map(userRoom);
        if (rooms.length > 0) this.server?.to(rooms).emit(event, payload);
    }

    emitToRoom(room: string, event: string, payload?: unknown): void {
        this.server?.to(room).emit(event, payload);
    }

    /** Adds every socket of the user to a room (e.g. `lobby:<id>`). */
    joinRoom(userId: string, room: string): void {
        this.server?.in(userRoom(userId)).socketsJoin(room);
    }

    leaveRoom(userId: string, room: string): void {
        this.server?.in(userRoom(userId)).socketsLeave(room);
    }
}
