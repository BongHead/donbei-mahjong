import { findWaits } from '../../hand-analyzer.js';
import { formatKinds, parseKinds } from '../../notation.js';
import { findLegalWaits } from '../../scoring.js';
import { fanSummary, meld, rulesWith, winHand } from '../../testing/hand-builder.js';
import { countKinds } from '../../tiles.js';

describe('single-wait fan', () => {
    it.each([
        ['单吊 pair wait', '456t 789b 234b 5z', '5z'],
        ['夹 middle wait', '46t 789b 234b 55z', '5t'],
        ['边 edge wait 1-2', '12t 789b 234b 55z', '3t'],
        ['边 edge wait 8-9', '89t 789b 234b 55z', '7t'],
    ])('gives 1 fan for a %s', (_name, concealed, winning) => {
        expect(fanSummary(winHand(concealed, winning, ['peng 111w']))).toEqual(['singleWait:1']);
    });

    it.each([
        ['two-sided wait', '45t 789b 234b 55z', '6t'],
        ['two-pair wait', '55t 789b 234b 55z', '5t'],
        ['three-sided wait', '34567t 789b 55z', '8t'],
    ])('gives nothing for a %s', (_name, concealed, winning) => {
        expect(fanSummary(winHand(concealed, winning, ['peng 111w']))).toEqual([]);
    });

    it('only counts waits that are legal wins', () => {
        // 2-3t waits on 1t or 4t, but only 1t gives the hand a terminal (R3), so 1t is the only legal wait.
        const before = countKinds(parseKinds('23t 678b 333b 55t'));
        const exposed = [meld('chi 234w')];
        expect(formatKinds(findWaits(before))).toBe('14t');
        expect(formatKinds(findLegalWaits(before, exposed, rulesWith()))).toBe('1t');
        expect(fanSummary(winHand('23t 678b 333b 55t', '1t', ['chi 234w']))).toEqual(['singleWait:1']);
    });

    it('drops pure edge waits when singleWaitIncludesEdge is off', () => {
        const rules = rulesWith({ singleWaitIncludesEdge: false });
        expect(fanSummary(winHand('12t 789b 234b 55z', '3t', ['peng 111w']), rules)).toEqual([]);
        expect(fanSummary(winHand('46t 789b 234b 55z', '5t', ['peng 111w']), rules)).toEqual(['singleWait:1']);
        expect(fanSummary(winHand('456t 789b 234b 5z', '5z', ['peng 111w']), rules)).toEqual(['singleWait:1']);
    });
});
