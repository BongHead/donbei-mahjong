import type { SpecialSet } from '@common/game/actions.js';
import type { MeldType } from '@common/game/meld.js';
import { DEFAULT_RULE_CONFIG, type RuleConfig } from '@common/game/rule-config.js';
import type { TileId, TileKind } from '@common/tiles/tile.js';
import { validateMeld, type ExposedMeld } from '../melds.js';
import { parseKinds } from '../notation.js';
import type { WinInput, WinRequirement } from '../rules/rule-context.js';
import { evaluateWin, readHand } from '../scoring.js';
import { countKinds } from '../tiles.js';

/**
 * Test-only helpers for writing hands in notation. Excluded from the production build.
 *
 * Melds are written as `<type> <tiles>`: `chi 123w`, `peng 555t`, `mingGang 1111b`, `anGang 7777z`,
 * `buGang 9999w`, `dragons 567z`, `winds 1234z`.
 */

const MELD_TYPES: Record<string, MeldType> = {
    chi: 'chi',
    peng: 'peng',
    mingGang: 'mingGang',
    anGang: 'anGang',
    buGang: 'buGang',
    dragons: 'specialSet',
    winds: 'specialSet',
};

/** Hands out distinct tile ids per kind, like a real set of 136 tiles. */
class TileAllocator {
    private readonly used = new Map<TileKind, number>();

    take(kind: TileKind): TileId {
        const copy = this.used.get(kind) ?? 0;
        if (copy >= 4) throw new RangeError(`Test hand uses more than 4 tiles of kind ${kind}`);
        this.used.set(kind, copy + 1);
        return kind * 4 + copy;
    }
}

export function meld(spec: string, allocator = new TileAllocator()): ExposedMeld {
    const [name, notation] = spec.trim().split(/\s+/, 2);
    const type = MELD_TYPES[name];
    if (!type || !notation) throw new SyntaxError(`Invalid meld spec "${spec}"`);
    const result: ExposedMeld = { type, tiles: parseKinds(notation).map((kind) => allocator.take(kind)) };
    if (type === 'specialSet') result.specialSet = name as SpecialSet;
    validateMeld(result);
    return result;
}

export interface WinOptions {
    selfDraw?: boolean;
}

/**
 * A hand that has just received its winning tile.
 * `concealed` is the hand *before* the winning tile; `winning` is a single tile, e.g. `5z`.
 */
export function winHand(concealed: string, winning: string, melds: string[] = [], options: WinOptions = {}): WinInput {
    const winningKinds = parseKinds(winning);
    if (winningKinds.length !== 1) throw new SyntaxError(`Expected one winning tile, got "${winning}"`);
    const allocator = new TileAllocator();
    const exposed = melds.map((spec) => meld(spec, allocator));
    const concealedKinds = [...parseKinds(concealed), winningKinds[0]];
    concealedKinds.forEach((kind) => allocator.take(kind));
    return { concealed: countKinds(concealedKinds), exposed, winningKind: winningKinds[0], selfDraw: options.selfDraw ?? false };
}

export function rulesWith(overrides: Partial<RuleConfig> = {}): RuleConfig {
    return { ...DEFAULT_RULE_CONFIG, ...overrides };
}

/** Whether a requirement passes for at least one reading of the hand. */
export function passesForSomeReading(requirement: WinRequirement, input: WinInput, rules: RuleConfig = rulesWith()): boolean {
    return readHand(input).some((context) => requirement.check(context, rules));
}

/** The fan breakdown of a hand as `id:fan` strings (e.g. `['gang:1', 'pengPengHu:3']`), or null if it isn't a legal win. */
export function fanSummary(input: WinInput, rules: RuleConfig = rulesWith()): string[] | null {
    const evaluation = evaluateWin(input, rules);
    return evaluation ? evaluation.fan.map((item) => `${item.id}:${item.fan}`) : null;
}
