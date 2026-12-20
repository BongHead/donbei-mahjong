import type { RuleConfig } from '@common/game/rule-config.js';
import { FIRST_WIND_KIND } from '@common/tiles/tile.js';
import { isTripletMeld, MAX_MELDS, meldTileKinds, opensDoor, type ExposedMeld } from '../engine/melds.js';
import { isTerminalOrHonor, SUIT_SIZE, type KindCounts } from '../engine/tiles.js';

/**
 * How far a hand is from a legal Dongbei win, counted in useful tiles still needed: -1 is complete, 0 is ready (one
 * tile away). Like the usual "shanten" number, but hands that miss a triplet, a suit or a terminal/honor count as
 * further away, because those hands can't win (RULES.md §5.2).
 */

/** What a player's exposed melds already provide. */
export interface ExposedProgress {
    melds: number;
    triplet: boolean;
    /** Only triplets and special sets so far, so peng peng hu is still possible. */
    onlyTriplets: boolean;
    doorOpen: boolean;
    /** Bit per suit: 1 wan, 2 tiao, 4 bing. */
    suits: number;
    terminalOrHonor: boolean;
}

/** One way to split part of a hand into blocks. `partials` are two tiles waiting for a third. */
interface Split {
    sets: number;
    partials: number;
    pair: boolean;
    /** Holds a triplet, or a pair that can become one. */
    triplet: boolean;
    suits: number;
    terminalOrHonor: boolean;
}

const ALL_SUITS = 0b111;
const CACHE_LIMIT = 20_000;
const EMPTY_SPLIT: Split = { sets: 0, partials: 0, pair: false, triplet: false, suits: 0, terminalOrHonor: false };
const splitCache = new Map<string, Split[]>();

export function exposedProgress(melds: readonly ExposedMeld[], rules: RuleConfig): ExposedProgress {
    const kinds = melds.flatMap(meldTileKinds);
    return {
        melds: melds.length,
        triplet: melds.some((meld) => isTripletMeld(meld) || (meld.type === 'specialSet' && rules.specialSetCountsAsTriplet)),
        onlyTriplets: melds.every((meld) => meld.type !== 'chi'),
        doorOpen: melds.some((meld) => opensDoor(meld, rules)),
        suits: kinds.reduce((suits, kind) => (kind < FIRST_WIND_KIND ? suits | (1 << Math.floor(kind / SUIT_SIZE)) : suits), 0),
        terminalOrHonor: kinds.some(isTerminalOrHonor),
    };
}

/** See the top of this file. With `tripletsOnly`, the distance to a peng peng hu. The open door is not included. */
export function distanceToWin(concealed: KindCounts, exposed: ExposedProgress, tripletsOnly = false): number {
    const needed = MAX_MELDS - exposed.melds;
    let combined: Split[] = [EMPTY_SPLIT];
    for (let group = 0; group < 4; group++) {
        const splits = groupSplits(concealed, group, tripletsOnly);
        if (splits.length === 1 && splits[0] === EMPTY_SPLIT) continue;
        const next: Split[] = [];
        for (const a of combined) {
            for (const b of splits) {
                if ((a.pair && b.pair) || a.sets + a.partials + b.sets + b.partials > needed) continue;
                next.push({
                    sets: a.sets + b.sets,
                    partials: a.partials + b.partials,
                    pair: a.pair || b.pair,
                    triplet: a.triplet || b.triplet,
                    suits: a.suits | b.suits,
                    terminalOrHonor: a.terminalOrHonor || b.terminalOrHonor,
                });
            }
        }
        combined = withoutWorse(next);
    }
    return Math.min(...combined.map((split) => splitDistance(split, needed, exposed)));
}

function splitDistance(split: Split, needed: number, exposed: ExposedProgress): number {
    const { sets, partials } = split;
    let freeMelds = needed - sets - partials;
    const freePair = split.pair ? 0 : 1;
    let distance = 2 * (needed - sets) - partials - (split.pair ? 1 : 0);

    let missingSuits = 0;
    for (let suits = ALL_SUITS & ~(split.suits | exposed.suits); suits; suits &= suits - 1) missingSuits++;
    let needsTerminal = !split.terminalOrHonor && !exposed.terminalOrHonor;

    // A requirement costs nothing extra while a block is still free to fill it; otherwise a block has to be replaced.
    if (!split.triplet && !exposed.triplet) {
        if (freeMelds > 0) freeMelds--;
        else distance += partials > 0 ? 1 : 2;
        missingSuits = Math.max(0, missingSuits - 1);
        needsTerminal = false;
    }
    const free = freeMelds + freePair;
    distance += Math.max(0, missingSuits - free);
    if (needsTerminal && missingSuits === 0 && free === 0) distance++;
    return distance;
}

/** Every useful split of one suit (groups 0-2) or of the honors (group 3). */
function groupSplits(concealed: KindCounts, group: number, tripletsOnly: boolean): Split[] {
    const start = group * SUIT_SIZE;
    const counts = concealed.slice(start, group === 3 ? concealed.length : start + SUIT_SIZE);
    if (counts.every((count) => count === 0)) return [EMPTY_SPLIT];
    const key = `${group === 3 ? 'h' : group}${tripletsOnly ? 't' : ''}${counts.join('')}`;
    let splits = splitCache.get(key);
    if (!splits) {
        splits = withoutWorse(enumerateSplits(counts, group, tripletsOnly));
        if (splitCache.size >= CACHE_LIMIT) splitCache.clear();
        splitCache.set(key, splits);
    }
    return splits;
}

function enumerateSplits(counts: number[], group: number, tripletsOnly: boolean): Split[] {
    const suited = group < 3;
    const suitBit = suited ? 1 << group : 0;
    const results = new Map<string, Split>();
    const isEnd = (index: number): boolean => !suited || index === 0 || index === SUIT_SIZE - 1;

    const visit = (index: number, split: Split): void => {
        while (index < counts.length && counts[index] === 0) index++;
        if (index === counts.length) {
            results.set(Object.values(split).join(), split);
            return;
        }
        const use = (offsets: number[], change: Partial<Split>): void => {
            for (const offset of offsets) counts[index + offset]--;
            const terminalOrHonor = split.terminalOrHonor || offsets.some((offset) => isEnd(index + offset));
            visit(index, { ...split, suits: suitBit, terminalOrHonor, ...change });
            for (const offset of offsets) counts[index + offset]++;
        };
        const addSet = { sets: split.sets + 1 };
        const addPartial = { partials: split.partials + 1 };
        const room = split.sets + split.partials < MAX_MELDS;

        if (room && counts[index] >= 3) use([0, 0, 0], { ...addSet, triplet: true });
        if (counts[index] >= 2) {
            if (!split.pair) use([0, 0], { pair: true });
            if (room) use([0, 0], { ...addPartial, triplet: true });
        }
        if (room && suited && !tripletsOnly) {
            const next = index + 1 < SUIT_SIZE && counts[index + 1] > 0;
            const afterNext = index + 2 < SUIT_SIZE && counts[index + 2] > 0;
            if (next && afterNext) use([0, 1, 2], addSet);
            if (next) use([0, 1], addPartial);
            if (afterNext) use([0, 2], addPartial);
        }
        // Leave the remaining copies of this tile out.
        const left = counts[index];
        counts[index] = 0;
        visit(index + 1, split);
        counts[index] = left;
    };
    visit(0, EMPTY_SPLIT);
    return [...results.values()];
}

/** Drops splits that another split with as many blocks beats or equals in every way. */
function withoutWorse(splits: Split[]): Split[] {
    const kept: Split[] = [];
    for (const split of splits) {
        if (kept.some((other) => covers(other, split))) continue;
        for (let i = kept.length - 1; i >= 0; i--) if (covers(split, kept[i])) kept.splice(i, 1);
        kept.push(split);
    }
    return kept;
}

function covers(a: Split, b: Split): boolean {
    return (
        a.sets >= b.sets &&
        a.sets + a.partials === b.sets + b.partials &&
        (a.pair || !b.pair) &&
        (a.triplet || !b.triplet) &&
        (a.terminalOrHonor || !b.terminalOrHonor) &&
        (a.suits & b.suits) === b.suits
    );
}
