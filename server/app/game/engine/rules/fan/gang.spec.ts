import { evaluateWin } from '../../scoring.js';
import { fanSummary, rulesWith, winHand } from '../../testing/hand-builder.js';

// The concealed part waits on 3t or 6t (two-sided), so no single-wait fan gets mixed in.
describe('gang fan', () => {
    it('gives 1 fan for a ming gang', () => {
        expect(fanSummary(winHand('45t 789b 234b 55z', '6t', ['mingGang 1111w']))).toEqual(['gang:1']);
    });

    it('gives 1 fan per ming or bu gang, with a count', () => {
        const hand = winHand('45t 789b 55z', '6t', ['mingGang 1111w', 'buGang 9999t']);
        expect(fanSummary(hand)).toEqual(['gang:2']);
        expect(evaluateWin(hand, rulesWith())?.fan[0].count).toBe(2);
    });

    it('gives nothing for a peng', () => {
        expect(fanSummary(winHand('45t 789b 234b 55z', '6t', ['peng 111w']))).toEqual([]);
    });
});
