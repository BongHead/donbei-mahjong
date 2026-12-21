import type { PlayerAction } from '@common/game/actions.js';
import type { Seat } from '@common/game/seat.js';
import { legalActions } from './legal-actions.js';
import { formatKinds, parseKinds } from './notation.js';
import { createRiggedWall } from './wall.js';
import { HAND_SIZE, startRound, type RoundState } from './round-state.js';
import { applyAction, IllegalActionError, isClaimWindowDecided, pendingSeats, settleClaims, timeoutAction } from './round.js';
import { seededRng } from './rng.js';
import { rulesWith } from './testing/hand-builder.js';
import { buildRound, discardOf, FILLER, play, tileIn } from './testing/round-builder.js';
import { kindOf } from './tiles.js';
import { wallRemaining } from './wall.js';

const rules = rulesWith();
const kinds = (ids: number[]): string => formatKinds(ids.map(kindOf));
const actionTypes = (round: RoundState, seat: Seat): string[] => legalActions(round, seat, rules).map((action) => action.type);

describe('dealing', () => {
    it('deals 13 tiles each and a 14th to the dealer, who starts', () => {
        const hands = ['123w 456w 789w 1234z', '123t 456t 789t 1234z', '123b 456b 789b 1234z', '111w 222t 333b 5556z'];
        const dealtWall = createRiggedWall(parseKinds(`${hands[2]} ${hands[3]} ${hands[0]} ${hands[1]} 7z`), [], seededRng(1));
        const round = startRound(1, 2, dealtWall);
        expect(round.activeSeat).toBe(2);
        expect(round.phase).toBe('turn');
        expect(round.players.map((player) => player.concealed.length)).toEqual([HAND_SIZE, HAND_SIZE, HAND_SIZE + 1, HAND_SIZE]);
        expect(kinds(round.players[2].concealed)).toBe('123456789b 12347z');
        expect(kindOf(round.players[2].drawnTile as number)).toBe(parseKinds('7z')[0]);
        expect(kinds(round.players[0].concealed)).toBe('123456789w 1234z');
        expect(wallRemaining(round.wall)).toBe(136 - 53);
        // The dealer holds all four winds, so the first-turn special set is offered.
        expect(legalActions(round, 2, rules)).toEqual([
            { type: 'specialSet', sets: ['winds'] },
            { type: 'discard', tileIds: round.players[2].concealed },
        ]);
        expect(actionTypes(round, 0)).toEqual([]);
    });
});

describe('discards and draws', () => {
    const base = (): RoundState =>
        buildRound({
            players: [{ concealed: `${FILLER[0]} 5z` }, { concealed: FILLER[1] }, { concealed: FILLER[2] }, { concealed: FILLER[3] }],
            wallFront: '6z',
        });

    it('opens a claim window, and the next seat draws when nobody can claim', () => {
        const round = base();
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '5z') }, rules).round;
        expect(discarded.phase).toBe('claimWindow');
        expect(pendingSeats(discarded)).toEqual([]);
        expect(isClaimWindowDecided(discarded, rules)).toBe(true);

        const { round: next, events } = settleClaims(discarded, rules);
        expect(next.phase).toBe('turn');
        expect(next.activeSeat).toBe(1);
        expect(next.players[1].concealed).toHaveLength(14);
        expect(kinds([next.players[1].drawnTile as number])).toBe('6z');
        expect(kinds(next.players[0].discards)).toBe('5z');
        expect(events).toEqual([{ type: 'drew', seat: 1, fromBack: false }]);
    });

    it('never modifies the state it was given', () => {
        const round = base();
        const before = JSON.stringify(round);
        play(round, [discardOf(round, 0, '5z')]);
        expect(JSON.stringify(round)).toBe(before);
    });

    it('ends the hand in a draw when the wall is empty', () => {
        const round = base();
        round.wall = { ...round.wall, front: round.wall.back };
        const { round: next } = play(round, [discardOf(round, 0, '5z')]);
        expect(next.phase).toBe('ended');
        expect(next.outcome).toEqual({ kind: 'draw', wins: [] });
    });

    it('rejects illegal actions without changing anything', () => {
        const round = base();
        expect(() => applyAction(round, 1, { type: 'discard', tileId: tileIn(round, 1, '2w') }, rules)).toThrow(IllegalActionError);
        expect(() => applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 1, '2w') }, rules)).toThrow(IllegalActionError);
        expect(() => applyAction(round, 0, { type: 'peng' }, rules)).toThrow(IllegalActionError);
        expect(() => applyAction(round, 0, { type: 'hu' }, rules)).toThrow(IllegalActionError);
    });

    it('times out by discarding the drawn tile, or passing on a claim', () => {
        const round = base();
        expect(timeoutAction(round, 0)).toEqual({ type: 'discard', tileId: tileIn(round, 0, '5z') });
        const discarded = applyAction(round, 0, timeoutAction(round, 0), rules).round;
        expect(timeoutAction(discarded, 2)).toEqual({ type: 'pass' });
    });
});

describe('peng and gang claims', () => {
    const withPeng = (): RoundState =>
        buildRound({
            players: [
                { concealed: `${FILLER[0]} 5z` },
                { concealed: FILLER[1] },
                { concealed: '3w 6w 9w 3t 6t 9t 3b 6b 9b 1w 1t 5z 5z' },
                { concealed: FILLER[3] },
            ],
            wallFront: '6z',
        });

    it('lets any seat peng, skipping the seats in between', () => {
        const round = withPeng();
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '5z') }, rules).round;
        expect(actionTypes(discarded, 2)).toEqual(['peng', 'pass']);
        expect(actionTypes(discarded, 1)).toEqual([]);
        expect(pendingSeats(discarded)).toEqual([2]);
        expect(isClaimWindowDecided(discarded, rules)).toBe(false);

        const { round: claimed, events } = play(discarded, [[2, { type: 'peng' }]]);
        expect(claimed.activeSeat).toBe(2);
        expect(claimed.turnKind).toBe('claim');
        expect(actionTypes(claimed, 2)).toEqual(['discard']);
        expect(claimed.players[2].melds).toHaveLength(1);
        expect(claimed.players[2].melds[0]).toMatchObject({ type: 'peng', fromSeat: 0 });
        expect(kinds(claimed.players[2].melds[0].tiles)).toBe('555z');
        expect(claimed.players[2].concealed).toHaveLength(11);
        expect(claimed.players[0].discards).toEqual([]);
        expect(events.map((event) => event.type)).toEqual(['claimed']);

        const afterDiscard = play(claimed, [discardOf(claimed, 2, '9b')]).round;
        expect(afterDiscard.activeSeat).toBe(3);
        expect(afterDiscard.players[3].concealed).toHaveLength(14);
    });

    it('treats a seat that never answered as passing when the timer runs out', () => {
        const round = withPeng();
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '5z') }, rules).round;
        expect(settleClaims(discarded, rules).round).toBe(discarded);
        const forced = settleClaims(discarded, rules, true).round;
        expect(forced.activeSeat).toBe(1);
        expect(forced.players[2].melds).toEqual([]);
    });

    it('ming gang claims 4 and draws a replacement from the back', () => {
        const round = buildRound({
            players: [
                { concealed: `${FILLER[0]} 5z` },
                { concealed: FILLER[1] },
                { concealed: '3w 6w 9w 3t 6t 9t 3b 6b 9b 1w 5z 5z 5z' },
                { concealed: FILLER[3] },
            ],
            wallFront: '1z',
            wallBack: '6z',
        });
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '5z') }, rules).round;
        expect(actionTypes(discarded, 2)).toEqual(['mingGang', 'peng', 'pass']);
        const { round: next, events } = play(discarded, [[2, { type: 'mingGang' }]]);
        expect(next.players[2].melds[0].type).toBe('mingGang');
        expect(kinds(next.players[2].melds[0].tiles)).toBe('5555z');
        expect(next.turnKind).toBe('draw');
        expect(kinds([next.players[2].drawnTile as number])).toBe('6z');
        expect(next.players[2].concealed).toHaveLength(11);
        expect(events.map((event) => event.type)).toEqual(['claimed', 'drew']);
    });

    it('an gang takes 4 from the hand and draws a replacement', () => {
        const round = buildRound({
            players: [
                { concealed: '5z 5z 5z 1w 4w 7w 1t 4t 7t 1b 4b 7b 9w 5z' },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
            wallBack: '6z',
        });
        expect(legalActions(round, 0, rules)).toContainEqual({ type: 'anGang', kinds: [31] });
        const { round: next } = play(round, [[0, { type: 'anGang', kind: 31 }]]);
        expect(next.players[0].melds[0].type).toBe('anGang');
        expect(next.players[0].concealed).toHaveLength(11);
        expect(kinds([next.players[0].drawnTile as number])).toBe('6z');
        expect(next.activeSeat).toBe(0);
    });

    it('offers no gang when the wall is empty (no replacement tile)', () => {
        const round = buildRound({
            players: [
                { concealed: '5z 5z 5z 1w 4w 7w 1t 4t 7t 1b 4b 7b 9w 5z' },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
        });
        round.wall = { ...round.wall, front: round.wall.back };
        expect(actionTypes(round, 0)).toEqual(['discard']);
    });
});

describe('chi', () => {
    const withChi = (seat2: string): RoundState =>
        buildRound({
            players: [{ concealed: `${FILLER[0]} 3w` }, { concealed: FILLER[1] }, { concealed: seat2 }, { concealed: FILLER[3] }],
            wallFront: '6z',
        });

    it('is offered only to the next seat, with every possible pair', () => {
        const round = withChi('4w 5w 9w 3t 6t 9t 3b 6b 9b 1w 1t 1b 5b');
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '3w') }, rules).round;
        const chi = legalActions(discarded, 1, rules).find((action) => action.type === 'chi');
        expect(chi && chi.type === 'chi' ? chi.options.map((pair) => kinds(pair)) : []).toEqual(['24w', '45w']);
        expect(actionTypes(discarded, 2)).toEqual([]);
    });

    it('makes a sequence with the claimed tile and leaves the player to discard', () => {
        const round = withChi(FILLER[2]);
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '3w') }, rules).round;
        const pair: [number, number] = [tileIn(discarded, 1, '2w'), tileIn(discarded, 1, '4w')];
        const { round: next } = play(discarded, [[1, { type: 'chi', tileIds: pair }]]);
        expect(next.players[1].melds[0]).toMatchObject({ type: 'chi', fromSeat: 0 });
        expect(kinds(next.players[1].melds[0].tiles)).toBe('234w');
        expect(next.activeSeat).toBe(1);
        expect(actionTypes(next, 1)).toEqual(['discard']);
    });

    it('rejects a chi with tiles that are not one of the options', () => {
        const round = withChi(FILLER[2]);
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '3w') }, rules).round;
        const wrong: PlayerAction = { type: 'chi', tileIds: [tileIn(discarded, 1, '2w'), tileIn(discarded, 1, '5w')] };
        expect(() => applyAction(discarded, 1, wrong, rules)).toThrow(IllegalActionError);
    });

    it('loses to a peng, even when the chi answered first', () => {
        const round = withChi('3w 3w 9w 3t 6t 9t 3b 6b 9b 1w 1t 1b 5b');
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '3w') }, rules).round;
        const chi: PlayerAction = { type: 'chi', tileIds: [tileIn(discarded, 1, '2w'), tileIn(discarded, 1, '4w')] };
        const afterChi = applyAction(discarded, 1, chi, rules).round;
        expect(isClaimWindowDecided(afterChi, rules)).toBe(false);

        const pengWins = play(afterChi, [[2, { type: 'peng' }]]).round;
        expect(pengWins.activeSeat).toBe(2);
        expect(pengWins.players[1].melds).toEqual([]);

        const chiWins = play(afterChi, [[2, { type: 'pass' }]]).round;
        expect(chiWins.activeSeat).toBe(1);
        expect(chiWins.players[1].melds[0].type).toBe('chi');
    });
});

describe('winning', () => {
    it('wins on a discard from any seat, even one that completes a sequence, and beats a peng', () => {
        const round = buildRound({
            players: [
                { concealed: `${FILLER[0]} 5z` },
                { concealed: FILLER[1] },
                { concealed: '23w 456t 789b 55b', melds: ['peng 111z'] },
                { concealed: '4w 4w 7w 7t 7b 8w 2t 3t 6t 2b 3b 6b 6w' },
            ],
        });
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '4w') }, rules).round;
        expect(actionTypes(discarded, 2)).toEqual(['hu', 'pass']);
        expect(actionTypes(discarded, 3)).toEqual(['peng', 'pass']);

        const afterPeng = applyAction(discarded, 3, { type: 'peng' }, rules).round;
        expect(isClaimWindowDecided(afterPeng, rules)).toBe(false);
        const { round: won } = play(afterPeng, [[2, { type: 'hu' }]]);
        expect(won.phase).toBe('ended');
        const [win] = won.outcome?.wins ?? [];
        expect(win).toMatchObject({ winner: 2, discarder: 0, selfDraw: false, robKong: false });
        expect(win.evaluation.totalFan).toBe(0);
        expect(win.payments).toEqual([{ from: 0, to: 2, fan: 1, points: 4, dealerBonus: true }]);
        expect(won.players[0].discards.map(kindOf)).not.toContain(parseKinds('4w')[0]);
    });

    const doubleWin = (): RoundState =>
        buildRound({
            players: [
                { concealed: `${FILLER[0]} 5z` },
                { concealed: '23w 456t 789b 55b', melds: ['peng 111z'] },
                { concealed: '56w 123t 789b 99t', melds: ['peng 222z'] },
                { concealed: FILLER[3] },
            ],
        });

    it('gives the win to the closest seat when two can hu (截胡)', () => {
        const round = doubleWin();
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '4w') }, rules).round;
        const farFirst = applyAction(discarded, 2, { type: 'hu' }, rules).round;
        expect(isClaimWindowDecided(farFirst, rules)).toBe(false);
        expect(play(farFirst, [[1, { type: 'hu' }]]).round.outcome?.wins.map((win) => win.winner)).toEqual([1]);
        expect(play(farFirst, [[1, { type: 'pass' }]]).round.outcome?.wins.map((win) => win.winner)).toEqual([2]);
    });

    it('lets every seat win with multipleWinners: all (一炮多响)', () => {
        const allRules = rulesWith({ multipleWinners: 'all' });
        const round = doubleWin();
        const discarded = applyAction(round, 0, { type: 'discard', tileId: tileIn(round, 0, '4w') }, allRules).round;
        const nearFirst = applyAction(discarded, 1, { type: 'hu' }, allRules).round;
        expect(isClaimWindowDecided(nearFirst, allRules)).toBe(false);
        const { round: won } = play(nearFirst, [[2, { type: 'hu' }]], allRules);
        expect(won.outcome?.wins.map((win) => win.winner)).toEqual([1, 2]);
        expect(won.outcome?.wins.flatMap((win) => win.payments.map((payment) => payment.from))).toEqual([0, 0]);
    });

    it('wins on a self-draw, paid by all three', () => {
        const round = buildRound({
            players: [
                { concealed: '23w 456t 789b 55b 1w', melds: ['peng 111z'] },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
        });
        expect(actionTypes(round, 0)[0]).toBe('hu');
        const { round: won } = play(round, [[0, { type: 'hu' }]]);
        const [win] = won.outcome?.wins ?? [];
        expect(win).toMatchObject({ winner: 0, discarder: null, selfDraw: true });
        expect(win.payments.map((payment) => [payment.from, payment.points])).toEqual([
            [1, 4],
            [2, 4],
            [3, 4],
        ]);
    });

    it('does not offer hu for a complete hand that breaks a requirement', () => {
        const round = buildRound({
            players: [{ concealed: '123w 456t 789b 333z 5t 5t' }, { concealed: FILLER[1] }, { concealed: FILLER[2] }, { concealed: FILLER[3] }],
        });
        expect(actionTypes(round, 0)).not.toContain('hu');
    });
});

describe('bu gang and robbing the kong', () => {
    const buGang = (): RoundState =>
        buildRound({
            players: [
                { concealed: '1w 4w 7w 1t 4t 7t 1b 4b 7b 9t 5w', melds: ['peng 555w'] },
                { concealed: '2w 6w 8w 2t 5t 8t 2b 5b 8b 9w 9t 9b 4w' },
                { concealed: '46w 456t 789b 55b', melds: ['peng 111z'] },
                { concealed: FILLER[3] },
            ],
            wallBack: '6z',
        });

    it('lets another player rob the kong; the gang maker pays', () => {
        const round = buGang();
        const opened = applyAction(round, 0, { type: 'buGang', tileId: tileIn(round, 0, '5w') }, rules).round;
        expect(opened.phase).toBe('robKongWindow');
        expect(actionTypes(opened, 2)).toEqual(['hu', 'pass']);
        expect(actionTypes(opened, 1)).toEqual([]);

        const { round: won } = play(opened, [[2, { type: 'hu' }]]);
        const [win] = won.outcome?.wins ?? [];
        expect(win).toMatchObject({ winner: 2, discarder: 0, robKong: true });
        expect(win.evaluation.fan.map((item) => item.id)).toEqual(['singleWait']);
        expect(win.payments).toEqual([{ from: 0, to: 2, fan: 2, points: 8, dealerBonus: true }]);
        expect(won.players[0].concealed).toHaveLength(10);
    });

    it('completes the bu gang with a replacement draw when nobody robs it', () => {
        const round = buGang();
        const opened = applyAction(round, 0, { type: 'buGang', tileId: tileIn(round, 0, '5w') }, rules).round;
        const { round: next } = play(opened, [[2, { type: 'pass' }]]);
        expect(next.phase).toBe('turn');
        expect(next.players[0].melds[0].type).toBe('buGang');
        expect(kinds(next.players[0].melds[0].tiles)).toBe('5555w');
        expect(kinds([next.players[0].drawnTile as number])).toBe('6z');
    });

    it('skips the window when robbing the kong is off', () => {
        const noRob = rulesWith({ allowRobKong: false });
        const round = buGang();
        const { round: next } = play(round, [[0, { type: 'buGang', tileId: tileIn(round, 0, '5w') }]], noRob);
        expect(next.phase).toBe('turn');
        expect(next.players[0].melds[0].type).toBe('buGang');
    });
});

describe('first-turn special sets', () => {
    const firstTurn = (): RoundState =>
        buildRound({
            players: [
                { concealed: '5z 6z 7z 1z 2z 3z 4z 1w 4w 7w 1t 4t 7t 9b', hasActed: false },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
            wallBack: '9w',
        });

    it('can lay the dragons (no draw) and the winds (one replacement draw)', () => {
        const round = firstTurn();
        expect(legalActions(round, 0, rules)).toContainEqual({ type: 'specialSet', sets: ['dragons', 'winds'] });

        const dragons = play(round, [[0, { type: 'specialSet', set: 'dragons' }]]).round;
        expect(dragons.players[0].concealed).toHaveLength(11);
        expect(dragons.players[0].melds[0]).toMatchObject({ type: 'specialSet', specialSet: 'dragons' });
        expect(legalActions(dragons, 0, rules)).toContainEqual({ type: 'specialSet', sets: ['winds'] });

        const both = play(dragons, [[0, { type: 'specialSet', set: 'winds' }]]).round;
        expect(both.players[0].concealed).toHaveLength(8);
        expect(kinds([both.players[0].drawnTile as number])).toBe('9w');
        expect(actionTypes(both, 0)).toEqual(['discard']);
    });

    it('is no longer offered after the first discard', () => {
        const round = firstTurn();
        round.players[0].hasActed = true;
        expect(actionTypes(round, 0)).toEqual(['discard']);
    });
});

describe('ready declaration (requireTing)', () => {
    const tingRules = rulesWith({ requireTing: true });
    const ready = (): RoundState =>
        buildRound({
            players: [
                { concealed: '23w 456t 789b 55b 1w', melds: ['peng 111z'] },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
            wallFront: '6z',
        });

    it('does not allow hu before declaring ready', () => {
        expect(legalActions(ready(), 0, tingRules).map((action) => action.type)).toEqual(['ting', 'discard']);
    });

    it('locks the hand after declaring, then allows the win', () => {
        const round = ready();
        const ting = legalActions(round, 0, tingRules).find((action) => action.type === 'ting');
        expect(ting && ting.type === 'ting' ? ting.tileIds : []).toContain(tileIn(round, 0, '1w'));

        const { round: declared, events } = play(round, [[0, { type: 'ting', tileId: tileIn(round, 0, '1w') }]], tingRules);
        expect(declared.players[0].ting).toBe(true);
        expect(events.map((event) => event.type)).toContain('tingDeclared');

        const discarded = applyAction(declared, 1, { type: 'discard', tileId: tileIn(declared, 1, '4w') }, tingRules).round;
        expect(legalActions(discarded, 0, tingRules).map((action) => action.type)).toEqual(['hu', 'pass']);
    });
});

describe('kou pai (扣牌)', () => {
    const rules = rulesWith();
    /** Seat 0 waits on 1w/4w once it throws 6z. Seat 1 has both a 4w and tiles to spare. */
    const oneAway = (drawn = '6z'): RoundState =>
        buildRound({
            players: [
                { concealed: `23w 456t 789b 55b ${drawn}`, melds: ['peng 111z'] },
                { concealed: FILLER[1] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
            wallFront: '7z',
        });
    const kouPai = (round: RoundState) => play(round, [[0, { type: 'ting', tileId: tileIn(round, 0, '6z') }]], rules).round;

    it('is offered only for discards that leave the hand one tile from a win', () => {
        const round = oneAway();
        expect(legalActions(round, 0, rules)).toContainEqual({ type: 'ting', tileIds: [tileIn(round, 0, '6z')] });
        const far = buildRound({
            players: [{ concealed: `${FILLER[0]} 5z` }, { concealed: FILLER[1] }, { concealed: FILLER[2] }, { concealed: FILLER[3] }],
        });
        expect(legalActions(far, 0, rules).map((action) => action.type)).not.toContain('ting');
        expect(legalActions(round, 0, rulesWith({ kouPai: false })).map((action) => action.type)).not.toContain('ting');
    });

    it('is optional, and adds a fan to the win', () => {
        const winOn4w = (round: RoundState) => {
            const discarded = applyAction(round, 1, { type: 'discard', tileId: tileIn(round, 1, '4w') }, rules).round;
            const { round: won } = play(discarded, [[0, { type: 'hu' }]], rules);
            return won.outcome!.wins[0];
        };
        const plain = oneAway();
        const without = winOn4w(play(plain, [[0, { type: 'discard', tileId: tileIn(plain, 0, '6z') }]], rules).round);
        const locked = winOn4w(kouPai(oneAway()));
        expect(without.evaluation.fan.map((item) => item.id)).not.toContain('kouPai');
        expect(locked.evaluation.fan).toContainEqual({ id: 'kouPai', label: 'Kou pai (扣牌)', fan: 1 });
        expect(locked.payments[0].points).toBe(2 * without.payments[0].points);
    });

    it('locks the hand: no more claims, and only the drawn tile can be thrown', () => {
        const round = kouPai(oneAway());
        const player = round.players[0];
        // A 5b would normally make a peng.
        const discarder = round.players[1];
        discarder.concealed = [...discarder.concealed.filter((id) => id !== tileIn(round, 1, '5b')), tileIn(round, 1, '5b')];
        const offered = applyAction(round, 1, { type: 'discard', tileId: tileIn(round, 1, '5b') }, rules).round;
        expect(legalActions(offered, 0, rules)).toEqual([]);

        const drawn = 4 * parseKinds('7z')[0];
        const myTurn: RoundState = { ...round, phase: 'turn', activeSeat: 0, turnKind: 'draw', claims: null };
        myTurn.players = [
            { ...player, concealed: [...player.concealed, drawn], drawnTile: drawn },
            ...round.players.slice(1),
        ] as RoundState['players'];
        expect(legalActions(myTurn, 0, rules)).toEqual([{ type: 'discard', tileIds: [drawn] }]);
    });
    it('is offered right after a chi or peng that leaves the hand one tile from a win', () => {
        // Seat 1 chis 1-2-3w on seat 0's 3w; throwing 7z then leaves 34w 456t 55b, waiting on 2w/5w.
        const round = buildRound({
            players: [
                { concealed: `${FILLER[0]} 3w` },
                { concealed: '12w 34w 456t 55b 7z', melds: ['peng 111z'] },
                { concealed: FILLER[2] },
                { concealed: FILLER[3] },
            ],
        });
        const afterChi = play(round, [
            discardOf(round, 0, '3w'),
            [1, { type: 'chi', tileIds: [tileIn(round, 1, '1w'), tileIn(round, 1, '2w')] }],
        ]).round;
        expect(afterChi.activeSeat).toBe(1);
        expect(legalActions(afterChi, 1, rules)).toContainEqual({ type: 'ting', tileIds: [tileIn(afterChi, 1, '7z')] });
    });
});
