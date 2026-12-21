import { createWall, type Wall } from './engine/wall.js';
import { cryptoRng, seededRng } from './engine/rng.js';

/** Timings for a game session, in milliseconds. Injectable so tests can run games quickly. */
export interface GameTiming {
    /** Extra time after the lobby's discard timer, so the countdown shown to players is never cut short by latency. */
    graceMs: number;
    /** Every claim window stays open at least this long, so a fast next draw doesn't reveal that nobody could claim. */
    minClaimWindowMs: number;
    /** How long after a player disconnects a bot starts playing for them (long enough for a page reload). */
    disconnectedMs: number;
    /** How long the hand-over screen stays before the next hand is dealt (unless everyone clicks "next hand"). */
    handOverMs: number;
    /** A game where every human player stays away this long is dropped. */
    abandonMs: number;
    /** How long a bot thinks on its turn, so people can follow what it does. */
    botTurnMs: number;
    /** How long a bot takes to answer a claim window. Shorter than `minClaimWindowMs`, so bots never slow the game down. */
    botClaimMs: number;
    /** A locked hand (kou pai) that can't win throws the tile it drew on its own, this long after drawing it. */
    autoDiscardMs: number;
}

export const GAME_TIMING = Symbol('GameTiming');
export const WALL_FACTORY = Symbol('WallFactory');

export type WallFactory = () => Wall;

export const DEFAULT_GAME_TIMING: GameTiming = {
    graceMs: 500,
    minClaimWindowMs: 800,
    disconnectedMs: 3000,
    handOverMs: 20_000,
    abandonMs: 300_000,
    botTurnMs: 1200,
    botClaimMs: 500,
    autoDiscardMs: 1000,
};

/**
 * Real games use a cryptographically secure shuffle. For development, `DEV_WALL_SEED=<number>` makes every wall
 * reproducible (never set it in production).
 */
export function defaultWallFactory(): WallFactory {
    const seed = Number(process.env.DEV_WALL_SEED);
    if (Number.isFinite(seed) && process.env.DEV_WALL_SEED) {
        const rng = seededRng(seed);
        return () => createWall(rng);
    }
    return () => createWall(cryptoRng);
}
