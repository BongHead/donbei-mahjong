import { fanSummary, rulesWith, winHand } from '../../testing/hand-builder.js';

describe('self-draw fan', () => {
    const hand = (selfDraw: boolean) => winHand('45t 789b 234b 55z', '6t', ['peng 111w'], { selfDraw });

    it('gives nothing by default', () => {
        expect(fanSummary(hand(true))).toEqual([]);
    });

    it('gives selfDrawFan on a self-draw only', () => {
        const rules = rulesWith({ selfDrawFan: 1 });
        expect(fanSummary(hand(true), rules)).toEqual(['selfDraw:1']);
        expect(fanSummary(hand(false), rules)).toEqual([]);
    });
});
