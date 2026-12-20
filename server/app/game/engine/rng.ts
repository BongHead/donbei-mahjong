import { randomInt } from 'node:crypto';

/** Source of randomness for the engine. Injected so tests and rigged games are reproducible. */
export interface Rng {
    /** A uniformly random integer in [0, maxExclusive). */
    nextInt(maxExclusive: number): number;
}

/** Cryptographically secure RNG, used for real games. */
export const cryptoRng: Rng = {
    nextInt: (maxExclusive) => randomInt(maxExclusive),
};

const UINT32_RANGE = 2 ** 32;

/** Deterministic RNG (mulberry32) for tests and development. Never use it for real games. */
export function seededRng(seed: number): Rng {
    let state = seed >>> 0;
    const nextUint32 = (): number => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return (t ^ (t >>> 14)) >>> 0;
    };
    return {
        nextInt: (maxExclusive) => Math.floor((nextUint32() / UINT32_RANGE) * maxExclusive),
    };
}

/** Fisher-Yates shuffle. Returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        const j = rng.nextInt(i + 1);
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}
