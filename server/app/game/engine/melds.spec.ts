import { isGang, isTripletMeld, opensDoor, validateMeld, type ExposedMeld } from './melds.js';
import { meld, rulesWith } from './testing/hand-builder.js';

describe('melds', () => {
    it.each(['chi 123w', 'chi 789b', 'peng 555t', 'peng 777z', 'mingGang 1111w', 'anGang 5555z', 'buGang 9999t', 'dragons 567z', 'winds 1234z'])(
        'accepts %s',
        (spec) => {
            expect(() => meld(spec)).not.toThrow();
        },
    );

    it.each([
        ['chi across suits', { type: 'chi', tiles: [28, 32, 36] }],
        ['chi with a gap', { type: 'chi', tiles: [0, 4, 12] }],
        ['chi of honors', { type: 'chi', tiles: [108, 112, 116] }],
        ['peng of mixed kinds', { type: 'peng', tiles: [0, 1, 4] }],
        ['gang of 3 tiles', { type: 'mingGang', tiles: [0, 1, 2] }],
        ['the same tile twice', { type: 'peng', tiles: [0, 0, 1] }],
        ['winds missing one', { type: 'specialSet', specialSet: 'winds', tiles: [108, 112, 116] }],
        ['dragons labelled as winds', { type: 'specialSet', specialSet: 'winds', tiles: [124, 128, 132] }],
        ['special set without a name', { type: 'specialSet', tiles: [124, 128, 132] }],
    ] as [string, ExposedMeld][])('rejects %s', (_name, invalid) => {
        expect(() => validateMeld(invalid)).toThrow(RangeError);
    });

    it('classifies triplets and gangs', () => {
        expect(isTripletMeld(meld('peng 555t'))).toBe(true);
        expect(isTripletMeld(meld('anGang 5555t'))).toBe(true);
        expect(isTripletMeld(meld('chi 345t'))).toBe(false);
        expect(isTripletMeld(meld('dragons 567z'))).toBe(false);
        expect(isGang(meld('buGang 5555t'))).toBe(true);
        expect(isGang(meld('peng 555t'))).toBe(false);
    });

    it('follows the open-door flags', () => {
        expect(opensDoor(meld('anGang 5555t'), rulesWith())).toBe(false);
        expect(opensDoor(meld('anGang 5555t'), rulesWith({ anGangOpensDoor: true }))).toBe(true);
        expect(opensDoor(meld('winds 1234z'), rulesWith())).toBe(true);
        expect(opensDoor(meld('winds 1234z'), rulesWith({ specialSetOpensDoor: false }))).toBe(false);
        expect(opensDoor(meld('chi 123w'), rulesWith({ specialSetOpensDoor: false, anGangOpensDoor: false }))).toBe(true);
    });
});
