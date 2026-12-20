import type { GameEvent } from '@common/game/game-events';
import type { MeldView } from '@common/game/meld';
import type { Seat } from '@common/game/seat';
import type { Tile } from '@common/tiles/tile';

/** One line of the game log. */
export type LogMove = { id: number; seat: Seat } & (
    | { type: 'discard'; tile: Tile; takenBy: Seat | null }
    /** `from`: who discarded the claimed tile. Null for melds made from the player's own tiles. */
    | { type: 'meld'; meld: MeldView; from: Seat | null }
    | { type: 'ready' }
    /** `from`: who discarded the winning tile. Null for a self-draw. */
    | { type: 'win'; tile: Tile; from: Seat | null; points: number }
);

/** All moves of one hand, newest first. */
export interface LogHand {
    number: number;
    dealer: Seat;
    moves: LogMove[];
    /** Null while the hand is being played. */
    outcome: 'win' | 'draw' | null;
}

/** Adds an event to the log (newest hand first). Returns a new log; events that aren't moves change nothing. */
export function addToLog(log: readonly LogHand[], event: GameEvent, current: Pick<LogHand, 'number' | 'dealer'>): LogHand[] {
    const known = log[0]?.number === current.number;
    const hand: LogHand = known ? { ...log[0] } : { ...current, moves: [], outcome: null };
    let id = log.reduce((sum, { moves }) => sum + moves.length, 0);
    const add = (move: LogMove): void => {
        hand.moves = [move, ...hand.moves];
    };

    switch (event.type) {
        case 'discarded':
            add({ id, type: 'discard', seat: event.seat, tile: event.tile, takenBy: null });
            break;
        case 'claimed':
            hand.moves = hand.moves.map((move) =>
                move.type === 'discard' && move.tile.id === event.meld.claimedTileId ? { ...move, takenBy: event.seat } : move,
            );
            add({ id, type: 'meld', seat: event.seat, meld: event.meld, from: event.meld.fromSeat ?? null });
            break;
        case 'declared':
            add({ id, type: 'meld', seat: event.seat, meld: event.meld, from: null });
            break;
        case 'tingDeclared':
            add({ id, type: 'ready', seat: event.seat });
            break;
        case 'won':
            hand.outcome = 'win';
            for (const win of event.result.wins) {
                const points = event.result.scoreChanges[win.winner];
                add({ id: id++, type: 'win', seat: win.winner, tile: win.winningTile, from: win.discarder, points });
            }
            break;
        case 'drawGame':
            hand.outcome = 'draw';
            break;
        case 'handStarted':
            break;
        default:
            return [...log];
    }
    return [hand, ...(known ? log.slice(1) : log)];
}
