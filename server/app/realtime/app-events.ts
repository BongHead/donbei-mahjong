import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Subject, type Observable } from 'rxjs';

/** Internal events, so services can react to each other without depending on each other. */
export type AppEvent =
    /** The user's first socket connected. */
    | { type: 'userConnected'; userId: string }
    /** The user's last socket disconnected. */
    | { type: 'userDisconnected'; userId: string }
    /** The user joined or left a lobby or a game. */
    | { type: 'statusChanged'; userId: string }
    /** A guest signed out or their session expired. Their account is about to be deleted. */
    | { type: 'guestLeft'; userId: string }
    /** A game finished or was abandoned. `points` is what each player (by user id) has left. */
    | { type: 'gameEnded'; gameId: string; lobbyId: string; points: Record<string, number> };

@Injectable()
export class AppEvents implements OnModuleDestroy {
    private readonly subject = new Subject<AppEvent>();
    readonly events$: Observable<AppEvent> = this.subject.asObservable();

    emit(event: AppEvent): void {
        this.subject.next(event);
    }

    onModuleDestroy(): void {
        this.subject.complete();
    }
}
