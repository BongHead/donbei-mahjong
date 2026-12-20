import type { Ack } from '@common/socket-events/payloads.js';
import { IllegalActionError } from '@app/game/engine/round.js';
import { HttpException, Logger } from '@nestjs/common';

const logger = new Logger('Socket');

/** Message for an error the player should see, or null for an unexpected one. */
export function userMessage(error: unknown): string | null {
    if (error instanceof IllegalActionError) return error.message;
    if (error instanceof HttpException) {
        const response = error.getResponse();
        if (typeof response === 'string') return response;
        const message = (response as { message?: unknown }).message;
        return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : error.message;
    }
    return null;
}

/** Runs a socket handler and turns its result or error into an acknowledgement. */
export async function respond<T extends object>(handler: () => Promise<T> | T): Promise<Ack<T>> {
    try {
        return { ok: true, ...(await handler()) };
    } catch (error) {
        const message = userMessage(error);
        if (message === null) logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
        return { ok: false, error: message ?? 'Something went wrong' };
    }
}
