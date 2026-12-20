import { USER_REPOSITORY, type UserRepository } from '@app/persistence/repositories.js';
import { AppEvents } from '@app/realtime/app-events.js';
import { RealtimeService } from '@app/realtime/realtime.service.js';
import { inBackground } from '@app/shared/background.js';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { GUEST_SESSION_TTL_MS } from './auth.service.js';

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
/** Sessions start a moment after their account, so wait a little longer than one lasts. */
const MARGIN_MS = 60 * 1000;

/**
 * Deletes guest accounts nobody can get back into: when a guest signs out, and once their session has expired (they
 * just closed the page). Guests who created an account are regular users and are never touched.
 */
@Injectable()
export class GuestCleanupService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(GuestCleanupService.name);
    private timer: ReturnType<typeof setInterval> | null = null;

    constructor(
        @Inject(USER_REPOSITORY) private readonly users: UserRepository,
        private readonly events: AppEvents,
        private readonly realtime: RealtimeService,
    ) {}

    onModuleInit(): void {
        const run = () => inBackground('delete expired guests', this.deleteExpired());
        run();
        this.timer = setInterval(run, CLEANUP_INTERVAL_MS);
        this.timer.unref();
    }

    onModuleDestroy(): void {
        if (this.timer) clearInterval(this.timer);
    }

    /** Takes the guest out of their lobby and game first (a bot plays on), so nothing refers to a missing account. */
    async delete(userId: string): Promise<void> {
        this.events.emit({ type: 'guestLeft', userId });
        this.realtime.disconnectUser(userId);
        await this.users.deleteGuest(userId);
    }

    async deleteExpired(now = Date.now()): Promise<void> {
        const guests = await this.users.findGuestsCreatedBefore(new Date(now - GUEST_SESSION_TTL_MS - MARGIN_MS).toISOString());
        // Someone still playing with an expired session may finish. The next run gets them.
        const gone = guests.filter((guest) => !this.realtime.isOnline(guest.id));
        for (const guest of gone) await this.delete(guest.id);
        if (gone.length > 0) this.logger.log(`Deleted ${gone.length} expired guest account(s)`);
    }
}
