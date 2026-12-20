import { completeConcealedCount, computePayments, evaluateWin, failedRequirements, isLegalWin, pointsForFan, readHand } from './scoring.js';
import { meld, rulesWith, winHand } from './testing/hand-builder.js';

const rules = rulesWith();
const [EAST, SOUTH, WEST, NORTH] = [0, 1, 2, 3] as const;

describe('scoring', () => {
    it('doubles the base of 2 for each fan', () => {
        expect([0, 1, 3, 5, 6].map(pointsForFan)).toEqual([2, 4, 16, 64, 128]);
    });

    it('knows how many concealed tiles a complete hand has', () => {
        expect(completeConcealedCount([])).toBe(14);
        expect(completeConcealedCount([meld('peng 111w')])).toBe(11);
        expect(() => completeConcealedCount(['chi 123w', 'chi 123t', 'chi 123b', 'peng 111z', 'peng 222z'].map((spec) => meld(spec)))).toThrow(
            RangeError,
        );
    });

    it('rejects a hand with the wrong number of tiles', () => {
        expect(() => evaluateWin(winHand('456t 789b 222b', '5t', ['chi 123w']), rules)).toThrow(RangeError);
    });

    it('scores a legal hand with no fan at the base of 2', () => {
        const evaluation = evaluateWin(winHand('45t 789b 234b 55z', '6t', ['peng 111w']), rules);
        expect(evaluation?.totalFan).toBe(0);
        expect(evaluation?.fan).toEqual([]);
    });

    it('returns null and names the failed requirements for an illegal hand', () => {
        const hand = winHand('456t 678b 234b 5t', '5t', ['chi 234w']);
        expect(evaluateWin(hand, rules)).toBeNull();
        expect(isLegalWin(hand, rules)).toBe(false);
        expect(failedRequirements(readHand(hand)[0], rules)).toEqual(['hasTriplet', 'terminalOrHonor']);
    });

    it('does not accept seven pairs (and a closed hand fails the open door anyway)', () => {
        expect(isLegalWin(winHand('11w 22w 99t 11b 55b 77z 1z', '1z'), rules)).toBe(false);
        expect(readHand(winHand('11w 22w 99t 11b 55b 77z 1z', '1z'))).toEqual([]);
    });

    it('lists fan items with labels and counts for the score screen', () => {
        const evaluation = evaluateWin(winHand('222b 33b 55z', '3b', ['anGang 1111w', 'anGang 9999t']), rulesWith({ anGangOpensDoor: true }));
        expect(evaluation?.fan).toEqual([
            { id: 'anGang', label: 'Hidden gang (暗杠)', fan: 4, count: 2 },
            { id: 'pengPengHu', label: 'All triplets (碰碰胡)', fan: 3 },
        ]);
    });

    it('needs an open door even for a hand full of hidden gangs', () => {
        expect(isLegalWin(winHand('222b 33b 55z', '3b', ['anGang 1111w', 'anGang 9999t']), rulesWith())).toBe(false);
    });
});

describe('RULES.md §7.4 example', () => {
    // South wins on a discard with an an gang and peng peng hu: 2 + 3 = 5 fan.
    const hand = winHand('999t 22b 55z', '2b', ['anGang 1111z', 'peng 555w']);

    it('scores 5 fan', () => {
        const evaluation = evaluateWin(hand, rules);
        expect(evaluation?.fan.map((item) => item.id)).toEqual(['anGang', 'pengPengHu']);
        expect(evaluation?.totalFan).toBe(5);
    });

    it('West pays 64 when West discarded', () => {
        expect(computePayments({ winner: SOUTH, dealer: EAST, selfDraw: false, discarder: WEST, totalFan: 5 }, rules)).toEqual([
            { from: WEST, to: SOUTH, fan: 5, points: 64, dealerBonus: false },
        ]);
    });

    it('East (the dealer) pays 128 when East discarded', () => {
        expect(computePayments({ winner: SOUTH, dealer: EAST, selfDraw: false, discarder: EAST, totalFan: 5 }, rules)).toEqual([
            { from: EAST, to: SOUTH, fan: 6, points: 128, dealerBonus: true },
        ]);
    });
});

describe('computePayments', () => {
    const summary = (payments: ReturnType<typeof computePayments>) => payments.map(({ from, fan, points }) => `${from}:${fan}:${points}`);

    it('self-draw: all three pay, the dealer pays 1 fan more', () => {
        const payments = computePayments({ winner: SOUTH, dealer: EAST, selfDraw: true, totalFan: 2 }, rules);
        expect(summary(payments)).toEqual(['0:3:16', '2:2:8', '3:2:8']);
        expect(payments.every((payment) => payment.to === SOUTH)).toBe(true);
    });

    it('dealer self-draw: everyone pays 1 fan more', () => {
        expect(summary(computePayments({ winner: EAST, dealer: EAST, selfDraw: true, totalFan: 2 }, rules))).toEqual(['1:3:16', '2:3:16', '3:3:16']);
    });

    it('dealer wins on a discard: the discarder pays 1 fan more', () => {
        expect(summary(computePayments({ winner: EAST, dealer: EAST, selfDraw: false, discarder: NORTH, totalFan: 0 }, rules))).toEqual(['3:1:4']);
    });

    it('allPay: everyone pays on a discard win', () => {
        const allPay = rulesWith({ discardPayment: 'allPay' });
        expect(summary(computePayments({ winner: SOUTH, dealer: EAST, selfDraw: false, discarder: WEST, totalFan: 1 }, allPay))).toEqual([
            '0:2:8',
            '2:1:4',
            '3:1:4',
        ]);
    });

    it('discarderDouble: everyone pays, the discarder double', () => {
        const discarderDouble = rulesWith({ discardPayment: 'discarderDouble' });
        expect(summary(computePayments({ winner: SOUTH, dealer: EAST, selfDraw: false, discarder: WEST, totalFan: 1 }, discarderDouble))).toEqual([
            '0:2:8',
            '2:2:8',
            '3:1:4',
        ]);
    });

    it('caps the fan of each payment at maxFan', () => {
        const capped = rulesWith({ maxFan: 4 });
        expect(summary(computePayments({ winner: SOUTH, dealer: EAST, selfDraw: true, totalFan: 4 }, capped))).toEqual([
            '0:4:32',
            '2:4:32',
            '3:4:32',
        ]);
    });

    it('rejects a discard win without a valid discarder', () => {
        expect(() => computePayments({ winner: SOUTH, dealer: EAST, selfDraw: false, totalFan: 1 }, rules)).toThrow(RangeError);
        expect(() => computePayments({ winner: SOUTH, dealer: EAST, selfDraw: false, discarder: SOUTH, totalFan: 1 }, rules)).toThrow(RangeError);
    });
});
