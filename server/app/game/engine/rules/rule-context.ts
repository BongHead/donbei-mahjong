import type { RuleConfig } from '@common/game/rule-config.js';
import type { TileKind } from '@common/tiles/tile.js';
import type { Decomposition } from '../hand-analyzer.js';
import type { ExposedMeld } from '../melds.js';
import type { KindCounts } from '../tiles.js';

/** A hand to check for a win. */
export interface WinInput {
    /** Concealed tiles, *including* the winning tile. */
    concealed: KindCounts;
    exposed: readonly ExposedMeld[];
    winningKind: TileKind;
    selfDraw: boolean;
    /** The player had locked their hand before winning (扣牌). */
    declaredReady?: boolean;
}

/** A hand read one particular way: what the win requirements look at. */
export interface ShapeContext extends WinInput {
    decomposition: Decomposition;
    /** Every tile kind in the hand, concealed and exposed. */
    allKinds: TileKind[];
}

/** A legal win read one particular way: what the fan rules look at. */
export interface WinContext extends ShapeContext {
    /** Kinds that would have made a legal win before the winning tile arrived (includes the winning kind). */
    legalWaits: TileKind[];
}

/** One of the conditions every win must meet (RULES.md §5.2). */
export interface WinRequirement {
    id: string;
    label: string;
    check(context: ShapeContext, rules: RuleConfig): boolean;
}

/** A source of fan (RULES.md §7.2). Returns 0 when it doesn't apply. */
export interface FanRule {
    id: string;
    label: string;
    /** Fan earned. */
    evaluate(context: WinContext, rules: RuleConfig): number;
    /** How many times the rule applied, for the breakdown (e.g. number of gangs). Defaults to no count. */
    count?(context: WinContext, rules: RuleConfig): number;
}
