import type { PlayerAction } from '@common/game/actions.js';
import type { PlayerView } from '@common/game/player-view.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import { SEATS, type PerSeat, type Seat } from '@common/game/seat.js';
import type { TileId } from '@common/tiles/tile.js';
import { matchApply, matchSettle, startMatch, type MatchState } from '../engine/match.js';
import { parseKinds } from '../engine/notation.js';
import { seededRng, shuffle } from '../engine/rng.js';
import { pendingSeats } from '../engine/round.js';
import { greedyAction } from '../engine/testing/greedy-player.js';
import { rulesWith } from '../engine/testing/hand-builder.js';
import { playMatch, viewOf } from '../engine/testing/play-match.js';
import { buildRound, FILLER, type RoundSpec } from '../engine/testing/round-builder.js';
import { kindOf } from '../engine/tiles.js';
import { createWall } from '../engine/wall.js';
import { chooseAction } from './bot-player.js';

const rules = rulesWith({});
const bot = (view: PlayerView): PlayerAction => {
    const action = chooseAction(view);
    if (!action) throw new Error('The bot had nothing to do');
    return action;
};

function tableWith(spec: RoundSpec, config: RuleConfig = rules): MatchState {
    const { match } = startMatch(config, createWall(seededRng(1)));
    match.round = buildRound(spec);
    return match;
}

const discardedKind = (action: PlayerAction) => (action.type === 'discard' || action.type === 'ting' ? kindOf(action.tileId) : null);

describe('bot player', () => {
    it('wins when it can', () => {
        const match = tableWith({
            players: [
                { concealed: '23w 456t 789b 55b 1w', melds: ['peng 111z'] },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
        });
        expect(bot(viewOf(match, 0))).toEqual({ type: 'hu' });
    });

    it('does nothing when it isn’t its move', () => {
        const match = tableWith({
            players: [{ concealed: `${FILLER[0]} 5z` }, { concealed: FILLER[1] }, { concealed: FILLER[2] }, { concealed: FILLER[3] }],
        });
        expect(chooseAction(viewOf(match, 1))).toBeNull();
    });

    it('throws the useless tile instead of breaking up a good hand', () => {
        const match = tableWith({
            players: [
                { concealed: '23w 456t 789b 55b 3z', melds: ['peng 111z'] },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
        });
        expect(discardedKind(bot(viewOf(match, 0)))).toBe(parseKinds('3z')[0]);
    });

    it('locks a good waiting hand for the extra fan', () => {
        const players: RoundSpec['players'] = [
            { concealed: '23w 456t 789b 55b 3z', melds: ['peng 111z'] },
            { concealed: FILLER[1] },
            { concealed: FILLER[2] },
            { concealed: FILLER[3] },
        ];
        const action = bot(viewOf(tableWith({ players }), 0));
        expect(action.type).toBe('ting');
    });

    it('keeps its only tiles of a suit, because a win needs all three', () => {
        const match = tableWith({
            players: [
                { concealed: '234w 678w 456t 5t 3b', melds: ['peng 111z'] },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
        });
        expect(discardedKind(bot(viewOf(match, 0)))).not.toBe(parseKinds('3b')[0]);
    });

    it('opens its door with a peng it needs', () => {
        let match = tableWith({
            players: [
                { concealed: `${FILLER[0]} 5z` },
                { concealed: FILLER[1] },
                { concealed: '55z 234w 678t 34b 88b 2t' },
                { concealed: FILLER[3] },
            ],
        });
        const red = match.round.players[0].concealed.find((id) => kindOf(id) === parseKinds('5z')[0]) as TileId;
        match = matchApply(match, 0, { type: 'discard', tileId: red }).match;
        expect(bot(viewOf(match, 2))).toEqual({ type: 'peng' });
    });

    it('decides the same whatever the hidden tiles are', () => {
        const rng = seededRng(7);
        let { match } = startMatch(rules, createWall(rng));
        let decisions = 0;
        while (match.phase === 'playing' && decisions < 60) {
            const inWindow = match.round.phase !== 'turn';
            for (const seat of pendingSeats(match.round)) {
                const action = bot(viewOf(match, seat));
                expect(bot(viewOf(withHiddenTilesShuffled(match, seat, seededRng(decisions)), seat))).toEqual(action);
                match = matchApply(match, seat, action).match;
                decisions++;
            }
            if (inWindow && match.phase === 'playing') match = matchSettle(match, true).match;
        }
        expect(decisions).toBeGreaterThan(20);
    });

    it.each<[string, Partial<RuleConfig>]>([
        ['default rules', {}],
        ['declaring ready', { requireTing: true }],
        ['several winners, all pay', { multipleWinners: 'all', discardPayment: 'allPay', anGangOpensDoor: true, maxFan: 3 }],
    ])('plays whole matches with only legal moves (%s)', { timeout: 30_000 }, (_name, config) => {
        let wins = 0;
        for (let seed = 1; seed <= 3; seed++) {
            const match = playMatch(rulesWith({ handsPerMatch: 4, ...config }), seed, [bot, bot, bot, bot]);
            wins += match.history.filter((hand) => hand.outcome === 'win').length;
        }
        // Good play rarely lets the wall run out.
        expect(wins).toBeGreaterThanOrEqual(6);
    });

    it('beats simple players', { timeout: 30_000 }, () => {
        const rng = seededRng(5);
        const simple = (view: PlayerView): PlayerAction =>
            greedyAction(
                view.legalActions,
                view.myHand.map((tile) => tile.id),
                rng,
            );
        let wins = 0;
        let botWins = 0;
        let points = 0;
        for (let seed = 1; seed <= 12; seed++) {
            const botSeat = (seed % 4) as Seat;
            const players = SEATS.map((seat) => (seat === botSeat ? bot : simple)) as PerSeat<typeof bot>;
            const match = playMatch(rulesWith({ handsPerMatch: 8 }), seed * 31, players);
            const winners = match.history.flatMap((hand) => hand.wins.map((win) => win.winner));
            wins += winners.length;
            botWins += winners.filter((winner) => winner === botSeat).length;
            points += match.scores[botSeat];
        }
        // An average player would win a quarter of the hands and end around 0.
        expect(botWins / wins).toBeGreaterThan(0.4);
        expect(points).toBeGreaterThan(0);
    });
});

/** The same table from `seat`'s point of view, with the wall and the other hands dealt differently. */
function withHiddenTilesShuffled(match: MatchState, seat: Seat, rng: ReturnType<typeof seededRng>): MatchState {
    const copy = structuredClone(match);
    const { wall, players } = copy.round;
    const others = players.filter((_, index) => index !== seat);
    const hidden = shuffle([...others.flatMap((player) => player.concealed), ...wall.tiles.slice(wall.front, wall.back)], rng);
    for (const player of others) player.concealed = player.concealed.map(() => hidden.pop() as TileId);
    copy.round.wall = { ...wall, tiles: [...wall.tiles.slice(0, wall.front), ...hidden, ...wall.tiles.slice(wall.back)] };
    return copy;
}
