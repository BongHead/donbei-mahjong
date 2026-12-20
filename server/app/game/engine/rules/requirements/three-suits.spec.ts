import { passesForSomeReading, winHand } from '../../testing/hand-builder.js';
import { threeSuits } from './three-suits.js';

describe('R2 threeSuits', () => {
    it('passes with wan, tiao and bing', () => {
        expect(passesForSomeReading(threeSuits, winHand('456t 789b 222b 5t', '5t', ['chi 123w']))).toBe(true);
    });

    it('counts a suit that only appears in an exposed meld', () => {
        expect(passesForSomeReading(threeSuits, winHand('123w 456t 789t 5t', '5t', ['peng 999b']))).toBe(true);
    });

    it('fails when a suit is missing', () => {
        expect(passesForSomeReading(threeSuits, winHand('456t 789t 222w 5z', '5z', ['chi 123w']))).toBe(false);
    });

    it('does not treat honors as a suit', () => {
        expect(passesForSomeReading(threeSuits, winHand('123w 456t 789t 5t', '5t', ['peng 111z']))).toBe(false);
    });
});
