import { type TileKind } from '@common/tiles/tile.js';
import { groupOf, isSuited, kindFromSuitRank, rankOf } from './tiles.js';

/**
 * Compact tile notation, used by tests, rigged walls and logs.
 *
 * Digits followed by a suit letter: `w` wan, `t` tiao, `b` bing, `z` honors.
 * Honors are numbered in TileKind order: 1 East, 2 South, 3 West, 4 North, 5 Red, 6 Green, 7 White.
 * Whitespace is ignored. Example: `123w 456t 789b 111z 55z`.
 */
const SUIT_LETTERS = { w: 'wan', t: 'tiao', b: 'bing' } as const;
const HONOR_COUNT = 7;
const FIRST_HONOR_KIND = 27;

export function parseKinds(notation: string): TileKind[] {
    const compact = notation.replace(/\s+/g, '');
    if (!/^(\d+[wtbz])*$/.test(compact)) throw new SyntaxError(`Invalid tile notation "${notation}"`);

    const kinds: TileKind[] = [];
    for (const [, digits, letter] of compact.matchAll(/(\d+)([wtbz])/g)) {
        for (const digit of digits) {
            const value = Number(digit);
            if (letter === 'z') {
                if (value < 1 || value > HONOR_COUNT) throw new SyntaxError(`Invalid honor "${digit}z" in "${notation}"`);
                kinds.push(FIRST_HONOR_KIND + value - 1);
            } else {
                if (value < 1) throw new SyntaxError(`Invalid rank "${digit}${letter}" in "${notation}"`);
                kinds.push(kindFromSuitRank(SUIT_LETTERS[letter as keyof typeof SUIT_LETTERS], value));
            }
        }
    }
    return kinds;
}

/** Formats kinds sorted and grouped by suit, e.g. `[0, 1, 2, 31, 31]` → `123w 55z`. */
export function formatKinds(kinds: Iterable<TileKind>): string {
    const groups = new Map<string, string>();
    for (const kind of [...kinds].sort((a, b) => a - b)) {
        const letter = isSuited(kind) ? groupOf(kind)[0] : 'z';
        const digit = isSuited(kind) ? rankOf(kind) : kind - FIRST_HONOR_KIND + 1;
        groups.set(letter, (groups.get(letter) ?? '') + digit);
    }
    return [...groups].map(([letter, digits]) => digits + letter).join(' ');
}
