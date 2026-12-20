import { readHand } from '../../scoring.js';
import { passesForSomeReading, rulesWith, winHand } from '../../testing/hand-builder.js';
import { hasTriplet } from './has-triplet.js';

describe('R1 hasTriplet', () => {
    it.each([
        ['a concealed ke', winHand('456t 789b 222b 5t', '5t', ['chi 123w'])],
        ['an exposed peng', winHand('456t 789b 234b 5t', '5t', ['peng 999w'])],
        ['a ming gang', winHand('456t 789b 234b 5t', '5t', ['mingGang 9999w'])],
        ['an an gang', winHand('456t 789b 234b 5t', '5t', ['anGang 9999w'])],
        ['a bu gang', winHand('456t 789b 234b 5t', '5t', ['buGang 9999w'])],
        ['a ke completed by the winning tile', winHand('456t 789b 22b 55t', '2b', ['chi 123w'])],
    ])('passes with %s', (_name, hand) => {
        expect(passesForSomeReading(hasTriplet, hand)).toBe(true);
    });

    it('fails when every set is a sequence', () => {
        expect(passesForSomeReading(hasTriplet, winHand('456t 789b 234b 5t', '5t', ['chi 123w']))).toBe(false);
    });

    it('does not count the pair', () => {
        expect(passesForSomeReading(hasTriplet, winHand('456t 789b 234b 9w', '9w', ['chi 123w']))).toBe(false);
    });

    it('counts a first-turn special set only with specialSetCountsAsTriplet', () => {
        const hand = winHand('456t 789b 5t', '5t', ['dragons 567z', 'chi 123w']);
        expect(passesForSomeReading(hasTriplet, hand)).toBe(false);
        expect(passesForSomeReading(hasTriplet, hand, rulesWith({ specialSetCountsAsTriplet: true }))).toBe(true);
    });

    it('depends on how an ambiguous hand is read', () => {
        const readings = readHand(winHand('111222333w 5t', '5t', ['chi 789b']));
        expect(new Set(readings.map((reading) => hasTriplet.check(reading, rulesWith())))).toEqual(new Set([false, true]));
    });
});
