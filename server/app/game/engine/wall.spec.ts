import { parseKinds } from './notation.js';
import { cryptoRng, seededRng, shuffle } from './rng.js';
import { kindOf } from './tiles.js';
import { createRiggedWall, createWall, createWallFromOrder, drawBack, drawFront, isWallEmpty, wallRemaining, type Wall } from './wall.js';

const sortedIds = (wall: Wall): number[] => [...wall.tiles].sort((a, b) => a - b);
const ALL_IDS = Array.from({ length: 136 }, (_, id) => id);

describe('rng', () => {
    it('seededRng is deterministic and stays in range', () => {
        const a = seededRng(42);
        const b = seededRng(42);
        const values = Array.from({ length: 200 }, () => a.nextInt(7));
        expect(values).toEqual(Array.from({ length: 200 }, () => b.nextInt(7)));
        expect(values.every((value) => Number.isInteger(value) && value >= 0 && value < 7)).toBe(true);
        expect(new Set(values).size).toBe(7);
    });

    it('shuffle returns a permutation without changing its input', () => {
        const input = [1, 2, 3, 4, 5];
        const output = shuffle(input, seededRng(1));
        expect(input).toEqual([1, 2, 3, 4, 5]);
        expect([...output].sort((a, b) => a - b)).toEqual(input);
    });
});

describe('wall', () => {
    it('holds every tile exactly once', () => {
        expect(sortedIds(createWall(seededRng(7)))).toEqual(ALL_IDS);
        expect(sortedIds(createWall(cryptoRng))).toEqual(ALL_IDS);
        expect(wallRemaining(createWall())).toBe(136);
    });

    it('is reproducible with the same seed and differs between seeds', () => {
        expect(createWall(seededRng(3)).tiles).toEqual(createWall(seededRng(3)).tiles);
        expect(createWall(seededRng(3)).tiles).not.toEqual(createWall(seededRng(4)).tiles);
    });

    it('draws from the front and the back without changing the original wall', () => {
        const wall = createWallFromOrder(ALL_IDS);
        const first = drawFront(wall);
        expect(first.tileId).toBe(0);
        const replacement = drawBack(first.wall);
        expect(replacement.tileId).toBe(135);
        expect(wallRemaining(replacement.wall)).toBe(134);
        expect(wallRemaining(wall)).toBe(136);
        expect(drawFront(replacement.wall).tileId).toBe(1);
        expect(drawBack(replacement.wall).tileId).toBe(134);
    });

    it('throws when drawing from an empty wall', () => {
        let wall = createWallFromOrder(ALL_IDS);
        for (let i = 0; i < 68; i++) wall = drawBack(drawFront(wall).wall).wall;
        expect(isWallEmpty(wall)).toBe(true);
        expect(() => drawFront(wall)).toThrow(RangeError);
        expect(() => drawBack(wall)).toThrow(RangeError);
    });

    it('rejects an order that is not a full set of tiles', () => {
        expect(() => createWallFromOrder(ALL_IDS.slice(1))).toThrow(RangeError);
        expect(() => createWallFromOrder([0, ...ALL_IDS.slice(1, 135), 0])).toThrow(RangeError);
        expect(() => createWallFromOrder([...ALL_IDS.slice(0, 135), 136])).toThrow(RangeError);
    });

    it('rigs chosen kinds at the front and back', () => {
        const front = parseKinds('123w 55z');
        const back = parseKinds('9b 1z');
        let wall = createRiggedWall(front, back, seededRng(5));
        expect(sortedIds(wall)).toEqual(ALL_IDS);

        const drawnFront: number[] = [];
        for (let i = 0; i < front.length; i++) {
            const draw = drawFront(wall);
            drawnFront.push(kindOf(draw.tileId));
            wall = draw.wall;
        }
        expect(drawnFront).toEqual(front);

        const firstBack = drawBack(wall);
        expect(kindOf(firstBack.tileId)).toBe(back[0]);
        expect(kindOf(drawBack(firstBack.wall).tileId)).toBe(back[1]);
    });

    it('refuses to rig a fifth copy of a kind', () => {
        expect(() => createRiggedWall(parseKinds('11111w'))).toThrow(RangeError);
        expect(() => createRiggedWall(parseKinds('111w'), parseKinds('11w'))).toThrow(RangeError);
    });
});
