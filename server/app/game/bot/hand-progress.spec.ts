import { meld, rulesWith } from '../engine/testing/hand-builder.js';
import { parseKinds } from '../engine/notation.js';
import { countKinds } from '../engine/tiles.js';
import { distanceToWin, exposedProgress } from './hand-progress.js';

const distance = (concealed: string, melds: string[] = [], tripletsOnly = false) =>
    distanceToWin(
        countKinds(parseKinds(concealed)),
        exposedProgress(
            melds.map((spec) => meld(spec)),
            rulesWith({}),
        ),
        tripletsOnly,
    );

describe('distance to a win', () => {
    it.each([
        ['a complete hand', '123w 456t 789b 55b', ['peng 111z'], -1],
        ['a ready hand', '23w 456t 789b 55b', ['peng 111z'], 0],
        ['one tile from ready', '23w 45t 789b 55b 9w', ['peng 111z'], 1],
    ])('counts %s', (_name, concealed, melds, expected) => {
        expect(distance(concealed, melds)).toBe(expected);
    });

    it('counts a missing triplet, suit or terminal as extra steps', () => {
        // All sequences: complete in shape, but no triplet.
        expect(distance('234w 456t 678b 55b', ['chi 123w'])).toBeGreaterThan(0);
        // No bing at all.
        expect(distance('234w 456t 678t 55t', ['peng 111z'])).toBeGreaterThan(-1);
        // Only 2-8.
        expect(distance('234w 456t 678b 55b', ['peng 222w'])).toBeGreaterThan(-1);
    });

    it('can measure the way to peng peng hu', () => {
        expect(distance('22w 333t 555b 88b', ['peng 111z'], true)).toBe(0);
        expect(distance('23w 333t 555b 88b', ['peng 111z'], true)).toBe(1);
    });
});
