import type { PerSeat, Seat } from '@common/game/seat.js';
import { matchApply, nextDealer, pointsOf, startMatch, startNextHand, toHandResult, type MatchState } from './match.js';
import { projectEvents, projectView, type ProjectionMeta } from './projection.js';
import { seededRng } from './rng.js';
import type { RoundOutcome } from './round-state.js';
import { rulesWith } from './testing/hand-builder.js';
import { buildRound, FILLER, tileIn } from './testing/round-builder.js';
import { createWall } from './wall.js';

const rules = rulesWith({ handsPerMatch: 2 });
const meta: ProjectionMeta = {
    gameId: 'game-1',
    version: 7,
    deadline: 123,
    identities: [
        { userId: 'a', displayName: 'A', connected: true, points: 1000, isBot: false },
        { userId: 'b', displayName: 'B', connected: true, points: 1000, isBot: false },
        { userId: 'c', displayName: 'C', connected: false, points: 1000, isBot: false },
        { userId: 'd', displayName: 'D', connected: true, points: 1000, isBot: false },
    ],
    readyForNext: [false, false, false, false],
    matchSummary: null,
};

/** A match whose current hand is the self-draw setup: the dealer (seat 0) can hu right away. */
function matchWithDealerWin(stakes?: PerSeat<number>): MatchState {
    const { match } = startMatch(rules, createWall(seededRng(1)), 0, stakes);
    match.round = buildRound({
        players: [
            { concealed: '23w 456t 789b 55b 1w', melds: ['peng 111z'] },
            { concealed: FILLER[1] },
            { concealed: FILLER[2] },
            { concealed: FILLER[3] },
        ],
    });
    return match;
}

describe('match', () => {
    it('starts with hand 1 dealt by the first dealer', () => {
        const { match, events } = startMatch(rules, createWall(seededRng(1)), 2);
        expect(match.phase).toBe('playing');
        expect(match.round.dealer).toBe(2);
        expect(events).toEqual([{ type: 'handStarted', handNumber: 1, dealer: 2 }]);
    });

    it('scores a finished hand and waits on the hand-over screen', () => {
        const { match, events } = matchApply(matchWithDealerWin(), 0, { type: 'hu' });
        expect(match.phase).toBe('handOver');
        expect(match.scores).toEqual([12, -4, -4, -4]);
        expect(match.history).toHaveLength(1);
        expect(match.history[0]).toMatchObject({ handNumber: 1, outcome: 'win', dealer: 0, scoreChanges: [12, -4, -4, -4] });
        expect(match.history[0].wins[0].winningTile.kind).toBe(0);
        expect(events.map((event) => event.type)).toEqual(['won']);
        expect(() => matchApply(match, 1, { type: 'pass' })).toThrow();
    });

    it('ends the match early when a player runs out, who pays only what they have', () => {
        const { match, events } = matchApply(matchWithDealerWin([100, 3, 4, 5]), 0, { type: 'hu' });
        expect(match.phase).toBe('matchOver');
        expect(match.scores).toEqual([11, -3, -4, -4]);
        expect([0, 1, 2, 3].map((seat) => pointsOf(match, seat as Seat))).toEqual([111, 0, 0, 1]);
        const { payments } = match.history[0].wins[0];
        expect(payments.map(({ from, points, owed }) => [from, points, owed])).toEqual([
            [1, 3, 4],
            [2, 4, undefined],
            [3, 4, undefined],
        ]);
        expect(events.map((event) => event.type)).toEqual(['won', 'matchEnded']);
    });

    it('keeps playing while everyone has points left', () => {
        expect(matchApply(matchWithDealerWin([5, 5, 5, 5]), 0, { type: 'hu' }).match.phase).toBe('handOver');
    });

    it('pays the first winner first when a player can’t afford several', () => {
        const { round } = matchApply(matchWithDealerWin(), 0, { type: 'hu' }).match;
        const win = round.outcome!.wins[0];
        const payment = { from: 3 as Seat, fan: 1, points: 4, dealerBonus: false };
        round.outcome!.wins = [
            { ...win, winner: 0, payments: [{ ...payment, to: 0 }] },
            { ...win, winner: 1, payments: [{ ...payment, to: 1 }] },
        ];
        expect(toHandResult(round, [10, 10, 10, 6]).scoreChanges).toEqual([4, 2, 0, -6]);
    });

    it('deals the next hand and ends the match after handsPerMatch hands', () => {
        const first = matchApply(matchWithDealerWin(), 0, { type: 'hu' }).match;
        const second = startNextHand(first, createWall(seededRng(2)));
        expect(second.match.round.handNumber).toBe(2);
        expect(second.match.round.dealer).toBe(0);
        expect(second.events).toEqual([{ type: 'handStarted', handNumber: 2, dealer: 0 }]);

        const last = second.match;
        last.round = buildRound({
            players: [
                { concealed: '23w 456t 789b 55b 1w', melds: ['peng 111z'] },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
        });
        last.round.handNumber = 2;
        const { match, events } = matchApply(last, 0, { type: 'hu' });
        expect(match.phase).toBe('matchOver');
        expect(match.scores).toEqual([24, -8, -8, -8]);
        expect(events.map((event) => event.type)).toEqual(['won', 'matchEnded']);
    });

    it.each([
        ['the dealer wins', { kind: 'win', wins: [{ winner: 0 }] }, true, 0],
        ['another seat wins', { kind: 'win', wins: [{ winner: 2 }] }, true, 1],
        ['the dealer is one of several winners', { kind: 'win', wins: [{ winner: 3 }, { winner: 0 }] }, true, 0],
        ['a draw (dealer keeps)', { kind: 'draw', wins: [] }, true, 0],
        ['a draw (dealerKeepsOnDraw off)', { kind: 'draw', wins: [] }, false, 1],
    ])('rotates the deal correctly when %s', (_name, outcome, keepsOnDraw, expected) => {
        expect(nextDealer(0, outcome as RoundOutcome, rulesWith({ dealerKeepsOnDraw: keepsOnDraw }))).toBe(expected as Seat);
    });

    it.each([
        ['the dealer wins', { kind: 'win', wins: [{ winner: 0 }] }, 0],
        ['another seat wins', { kind: 'win', wins: [{ winner: 2 }] }, 2],
        ['the seat before the dealer wins', { kind: 'win', wins: [{ winner: 3 }] }, 3],
        ['the dealer is one of several winners', { kind: 'win', wins: [{ winner: 3 }, { winner: 0 }] }, 0],
        ['several others win', { kind: 'win', wins: [{ winner: 2 }, { winner: 3 }] }, 2],
        ['a draw', { kind: 'draw', wins: [] }, 0],
    ])('gives the deal to the winner when %s (dealerAfterWin: winner)', (_name, outcome, expected) => {
        expect(nextDealer(0, outcome as RoundOutcome, rulesWith({ dealerAfterWin: 'winner' }))).toBe(expected as Seat);
    });
});

describe('projection', () => {
    const anGangRound = (): MatchState => {
        const { match } = startMatch(rules, createWall(seededRng(1)));
        match.round = buildRound({
            players: [
                { concealed: '1w 4w 7w 1t 4t 7t 1b 4b 7b 9t 5w', melds: ['anGang 5555z'] },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
        });
        return match;
    };

    it('shows a player their own tiles and only counts for the others', () => {
        const match = anGangRound();
        const mine = projectView(match, 0, meta);
        expect(mine.myHand).toHaveLength(11);
        expect(mine.myDrawnTile).toBe(tileIn(match.round, 0, '5w'));
        expect(mine.legalActions.map((action) => action.type)).toEqual(['discard']);
        expect(mine.seats[1].concealedCount).toBe(13);
        expect(mine.seats[2]).toMatchObject({ userId: 'c', displayName: 'C', connected: false });
        expect(mine).toMatchObject({ gameId: 'game-1', version: 7, deadline: 123, phase: 'turn', mySeat: 0, activeSeat: 0 });

        const theirs = projectView(match, 1, meta);
        expect(theirs.myHand.map((tile) => tile.id)).toEqual([...match.round.players[1].concealed].sort((a, b) => a - b));
        expect(theirs.myDrawnTile).toBeNull();
        expect(theirs.legalActions).toEqual([]);
    });

    it('keeps an opponent’s an gang face down until the hand is over', () => {
        const match = anGangRound();
        expect(projectView(match, 0, meta).seats[0].melds[0].tiles).toHaveLength(4);
        expect(projectView(match, 1, meta).seats[0].melds[0]).toEqual({ type: 'anGang', tiles: [], hidden: true });

        match.phase = 'handOver';
        expect(projectView(match, 1, meta).seats[0].melds[0].tiles).toHaveLength(4);
    });

    it('hides an opponent’s an gang in events', () => {
        const event = { type: 'declared' as const, seat: 0 as Seat, meld: { type: 'anGang' as const, tiles: [{ id: 124, kind: 31 }] } };
        expect(projectEvents([event], 0)).toEqual([event]);
        expect(projectEvents([event], 2)).toEqual([{ ...event, meld: { type: 'anGang', tiles: [], hidden: true } }]);
    });
});
