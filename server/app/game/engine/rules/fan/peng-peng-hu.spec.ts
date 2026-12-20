import { evaluateWin } from '../../scoring.js';
import { fanSummary, rulesWith, winHand } from '../../testing/hand-builder.js';

describe('peng peng hu fan', () => {
    it('gives 3 fan when every set is a triplet', () => {
        expect(fanSummary(winHand('222b 33b 55z', '3b', ['peng 111w', 'peng 999t']))).toEqual(['pengPengHu:3']);
    });

    it('counts gangs as triplets and adds their fan', () => {
        expect(fanSummary(winHand('222b 33b 55z', '3b', ['anGang 1111w', 'mingGang 9999t']))).toEqual(['gang:1', 'anGang:2', 'pengPengHu:3']);
    });

    it('is not broken by a special set', () => {
        expect(fanSummary(winHand('999t 22b 33b', '2b', ['dragons 567z', 'peng 111w']))).toEqual(['specialSet:1', 'pengPengHu:3']);
    });

    it('gives nothing with an exposed chi', () => {
        expect(fanSummary(winHand('222b 33b 55z', '3b', ['chi 123w', 'peng 999t']))).toEqual([]);
    });

    it('gives nothing with a concealed sequence', () => {
        expect(fanSummary(winHand('234b 33b 55z', '3b', ['peng 111w', 'peng 999t']))).toEqual([]);
    });

    it('reads an ambiguous hand as triplets when that scores more', () => {
        // 111222333w is three triplets or three sequences. The 5t pair is the only wait (单吊).
        const hand = winHand('111222333w 5t', '5t', ['peng 999b']);
        const evaluation = evaluateWin(hand, rulesWith());
        expect(fanSummary(hand)).toEqual(['singleWait:1', 'pengPengHu:3']);
        expect(evaluation?.totalFan).toBe(4);
        expect(evaluation?.context.decomposition.melds.every((meld) => meld.type === 'ke')).toBe(true);
    });
});
