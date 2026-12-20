import { fanSummary, winHand } from '../../testing/hand-builder.js';

describe('first-turn special set fan', () => {
    it('gives 1 fan for the three dragons', () => {
        expect(fanSummary(winHand('45t 789b 22b', '6t', ['dragons 567z', 'peng 111w']))).toEqual(['specialSet:1']);
    });

    it('gives 1 fan for the four winds', () => {
        expect(fanSummary(winHand('45t 789b 22b', '6t', ['winds 1234z', 'peng 111w']))).toEqual(['specialSet:1']);
    });

    it('gives 2 fan for both sets', () => {
        expect(fanSummary(winHand('45t 22b', '6t', ['dragons 567z', 'winds 1234z', 'peng 999w']))).toEqual(['specialSet:2']);
    });
});
