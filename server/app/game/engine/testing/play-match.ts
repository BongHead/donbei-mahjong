import type { PlayerAction } from '@common/game/actions.js';
import type { PlayerView } from '@common/game/player-view.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import { SEATS, type PerSeat, type Seat } from '@common/game/seat.js';
import { matchApply, matchSettle, startMatch, startNextHand, type MatchState } from '../match.js';
import { projectView, type SeatIdentity } from '../projection.js';
import { seededRng } from '../rng.js';
import { pendingSeats } from '../round.js';
import { createWall } from '../wall.js';

/** Test-only: what `seat` would be sent. */
export function viewOf(match: MatchState, seat: Seat): PlayerView {
    return projectView(match, seat, {
        gameId: 'g',
        version: 1,
        deadline: null,
        identities: SEATS.map((other) => ({
            userId: `u${other}`,
            displayName: `P${other}`,
            connected: true,
            isBot: false,
            points: 1000,
        })) as PerSeat<SeatIdentity>,
        readyForNext: [false, false, false, false],
        matchSummary: null,
    });
}

/** Test-only: plays a whole match where each seat decides from its own view. */
export function playMatch(rules: RuleConfig, seed: number, players: PerSeat<(view: PlayerView) => PlayerAction>): MatchState {
    const rng = seededRng(seed);
    let { match } = startMatch(rules, createWall(rng), (seed % 4) as Seat);
    while (match.phase !== 'matchOver') {
        if (match.phase === 'handOver') {
            match = startNextHand(match, createWall(rng)).match;
            continue;
        }
        const inWindow = match.round.phase !== 'turn';
        for (const seat of pendingSeats(match.round)) match = matchApply(match, seat, players[seat](viewOf(match, seat))).match;
        if (inWindow && match.phase === 'playing') match = matchSettle(match, true).match;
    }
    return match;
}
