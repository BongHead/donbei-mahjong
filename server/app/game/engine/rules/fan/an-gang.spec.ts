import { fanSummary, winHand } from '../../testing/hand-builder.js';

describe('an gang fan', () => {
    it('gives 2 fan for an an gang', () => {
        expect(fanSummary(winHand('45t 234b 55z', '6t', ['anGang 1111w', 'chi 789t']))).toEqual(['anGang:2']);
    });

    it('gives 2 fan per an gang', () => {
        expect(fanSummary(winHand('45t 55z', '6t', ['anGang 1111w', 'anGang 9999b', 'chi 789t']))).toEqual(['anGang:4']);
    });

    it('scores ming and an gangs separately', () => {
        expect(fanSummary(winHand('45t 55z', '6t', ['anGang 1111w', 'mingGang 9999b', 'chi 789t']))).toEqual(['gang:1', 'anGang:2']);
    });
});
