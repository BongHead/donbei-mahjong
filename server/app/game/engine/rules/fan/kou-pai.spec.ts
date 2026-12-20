import { fanSummary, rulesWith, winHand } from '../../testing/hand-builder.js';

describe('kou pai fan', () => {
    const hand = (declaredReady: boolean) => ({ ...winHand('45t 789b 234b 55z', '6t', ['peng 111w']), declaredReady });

    it('gives 1 fan for a win with a locked hand', () => {
        expect(fanSummary(hand(true))).toEqual(['kouPai:1']);
        expect(fanSummary(hand(false))).toEqual([]);
    });

    it('gives nothing when the rule is off', () => {
        expect(fanSummary(hand(true), rulesWith({ kouPai: false, requireTing: true }))).toEqual([]);
    });
});
