import { passesForSomeReading, rulesWith, winHand } from '../../testing/hand-builder.js';
import { openDoor } from './open-door.js';

describe('R4 openDoor', () => {
    it.each(['chi 123w', 'peng 111w', 'mingGang 1111w', 'buGang 1111w'])('passes with %s', (meld) => {
        expect(passesForSomeReading(openDoor, winHand('456t 789b 222b 5t', '5t', [meld]))).toBe(true);
    });

    it('fails for a fully concealed hand, even when winning on a discard', () => {
        expect(passesForSomeReading(openDoor, winHand('123w 456t 789b 222b 5t', '5t'))).toBe(false);
    });

    it('does not count an an gang unless anGangOpensDoor', () => {
        const hand = winHand('123w 456t 789b 5t', '5t', ['anGang 2222b']);
        expect(passesForSomeReading(openDoor, hand)).toBe(false);
        expect(passesForSomeReading(openDoor, hand, rulesWith({ anGangOpensDoor: true }))).toBe(true);
    });

    it('counts a first-turn special set unless specialSetOpensDoor is off', () => {
        const hand = winHand('123w 456t 789b 5t', '5t', ['winds 1234z']);
        expect(passesForSomeReading(openDoor, hand)).toBe(true);
        expect(passesForSomeReading(openDoor, hand, rulesWith({ specialSetOpensDoor: false }))).toBe(false);
    });
});
