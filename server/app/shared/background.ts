import { Logger } from '@nestjs/common';

const logger = new Logger('Background');

/**
 * Runs work nobody waits for. A failure (e.g. the database not answering) is logged: left unhandled, it would stop
 * the whole server and every game on it.
 */
export function inBackground(what: string, work: Promise<unknown>): void {
    work.catch((error: unknown) => logger.error(`Could not ${what}: ${error instanceof Error ? error.message : String(error)}`));
}
