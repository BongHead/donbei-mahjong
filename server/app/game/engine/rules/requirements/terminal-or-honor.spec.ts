import { passesForSomeReading, winHand } from '../../testing/hand-builder.js';
import { terminalOrHonor } from './terminal-or-honor.js';

describe('R3 terminalOrHonor', () => {
    it.each([
        ['a 1 in an exposed chi', winHand('456t 678b 333b 5t', '5t', ['chi 123w'])],
        ['a 9 in the pair', winHand('456t 678b 333b 9t', '9t', ['chi 234w'])],
        ['an honor in an exposed peng', winHand('234w 456t 678b 5t', '5t', ['peng 666z'])],
        ['the winning tile itself', winHand('78t 678b 333b 55b', '9t', ['chi 234w'])],
    ])('passes with %s', (_name, hand) => {
        expect(passesForSomeReading(terminalOrHonor, hand)).toBe(true);
    });

    it('fails when every tile is a 2-8', () => {
        expect(passesForSomeReading(terminalOrHonor, winHand('456t 678b 333b 5t', '5t', ['chi 234w']))).toBe(false);
    });
});
