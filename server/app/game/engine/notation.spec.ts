import { formatKinds, parseKinds } from './notation.js';

describe('tile notation', () => {
    it('parses suits and honors', () => {
        expect(parseKinds('123w')).toEqual([0, 1, 2]);
        expect(parseKinds('9t 1b')).toEqual([17, 18]);
        expect(parseKinds('1234567z')).toEqual([27, 28, 29, 30, 31, 32, 33]);
        expect(parseKinds('')).toEqual([]);
    });

    it('keeps the written order', () => {
        expect(parseKinds('5z 1w')).toEqual([31, 0]);
    });

    it('rejects invalid notation', () => {
        expect(() => parseKinds('123')).toThrow(SyntaxError);
        expect(() => parseKinds('0w')).toThrow(SyntaxError);
        expect(() => parseKinds('8z')).toThrow(SyntaxError);
        expect(() => parseKinds('12x')).toThrow(SyntaxError);
    });

    it('formats sorted and grouped by suit', () => {
        expect(formatKinds(parseKinds('55z 789b 123w 456t'))).toBe('123w 456t 789b 55z');
        expect(formatKinds([])).toBe('');
    });
});
