import { effect, inject, Injectable, signal } from '@angular/core';
import type { Ack } from '@common/socket-events/payloads';
import { Observable, Subject, filter, map, share } from 'rxjs';
import { io, type Socket } from 'socket.io-client';
import { SERVER_ORIGIN } from '../server-url';
import { AuthService } from './auth.service';

interface IncomingMessage {
    event: string;
    payload: unknown;
}

const ACK_TIMEOUT_MS = 10_000;
/** Wait before connecting again after the server had trouble checking the session. */
const RETRY_MS = 3000;

/** The one Socket.IO connection, opened while signed in. The dev server proxies /socket.io to the NestJS server. */
@Injectable({ providedIn: 'root' })
export class SocketService {
    private readonly auth = inject(AuthService);
    private socket: Socket | null = null;
    private readonly incoming = new Subject<IncomingMessage>();
    private readonly reconnected = new Subject<void>();

    readonly connected = signal(false);
    /** Emits after the socket reconnects, so pages can resync their state. */
    readonly reconnected$ = this.reconnected.asObservable();

    constructor() {
        effect(() => {
            const token = this.auth.token();
            this.disconnect();
            if (token) this.connect(token);
        });
    }

    on<T>(event: string): Observable<T> {
        return this.incoming.pipe(
            filter((message) => message.event === event),
            map((message) => message.payload as T),
            share(),
        );
    }

    /** Sends a message and waits for the server's acknowledgement. */
    request<T extends object = object>(event: string, payload: unknown = {}): Promise<Ack<T>> {
        const socket = this.socket;
        if (!socket) return Promise.resolve({ ok: false, error: 'Not connected' });
        return new Promise((resolve) => {
            socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (error: unknown, ack: Ack<T>) => {
                resolve(error ? { ok: false, error: 'The server did not answer' } : ack);
            });
        });
    }

    private connect(token: string): void {
        // An empty address would be read as a URL, so pass undefined for "same address as the page".
        const socket = io(SERVER_ORIGIN || undefined, { auth: { token }, transports: ['websocket'] });
        let connectedBefore = false;
        socket.on('connect', () => {
            this.connected.set(true);
            if (connectedBefore) this.reconnected.next();
            connectedBefore = true;
        });
        socket.on('disconnect', () => this.connected.set(false));
        socket.on('connect_error', (error) => {
            if (error.message === 'unauthorized') void this.auth.sessionLost();
            // Socket.IO only retries by itself when the server can't be reached, not when it refuses the connection.
            else if (!socket.active) setTimeout(() => this.socket === socket && socket.connect(), RETRY_MS);
        });
        socket.onAny((event: string, payload: unknown) => this.incoming.next({ event, payload }));
        this.socket = socket;
    }

    private disconnect(): void {
        this.socket?.removeAllListeners();
        this.socket?.disconnect();
        this.socket = null;
        this.connected.set(false);
    }
}
