import type { RuleConfig } from '@common/game/rule-config.js';
import type { FanItem, Payment } from '@common/game/scoring.js';
import { SEATS, type Seat } from '@common/game/seat.js';
import type { TileKind } from '@common/tiles/tile.js';
import { decompose, findWaits } from './hand-analyzer.js';
import { MAX_MELDS, meldTileKinds, type ExposedMeld } from './melds.js';
import { FAN_RULES } from './rules/fan/index.js';
import { REQUIREMENTS } from './rules/requirements/index.js';
import type { ShapeContext, WinContext, WinInput } from './rules/rule-context.js';
import { countsToKinds, totalTiles, type KindCounts } from './tiles.js';

/** Points for 0 fan (RULES.md §7.1). */
export const BASE_POINTS = 2;
const DEALER_BONUS_FAN = 1;
const DISCARDER_DOUBLE_FAN = 1;

/** `2 × 2^fan` */
export function pointsForFan(fan: number): number {
    return BASE_POINTS * 2 ** fan;
}

/** The best legal reading of a winning hand. */
export interface WinEvaluation {
    context: WinContext;
    /** Only the rules that applied (non-zero fan). */
    fan: FanItem[];
    totalFan: number;
}

/** How many concealed tiles a complete hand has with these melds exposed: 14, 11, 8, 5 or 2. */
export function completeConcealedCount(exposed: readonly ExposedMeld[]): number {
    if (exposed.length > MAX_MELDS) throw new RangeError(`At most ${MAX_MELDS} melds, got ${exposed.length}`);
    return 3 * (MAX_MELDS - exposed.length) + 2;
}

/** Ids of the requirements this reading of the hand fails. Empty = legal. */
export function failedRequirements(context: ShapeContext, rules: RuleConfig): string[] {
    return REQUIREMENTS.filter((requirement) => !requirement.check(context, rules)).map((requirement) => requirement.id);
}

/** Every way to read a complete hand (one per decomposition), legal or not. */
export function readHand(input: WinInput): ShapeContext[] {
    assertCompleteHand(input.concealed, input.exposed);
    const allKinds = [...countsToKinds(input.concealed), ...input.exposed.flatMap(meldTileKinds)];
    return decompose(input.concealed).map((decomposition): ShapeContext => ({ ...input, decomposition, allKinds }));
}

/** Every reading of the hand that is a legal win. Empty when the hand isn't a legal win. */
export function legalReadings(input: WinInput, rules: RuleConfig): ShapeContext[] {
    return readHand(input).filter((context) => failedRequirements(context, rules).length === 0);
}

export function isLegalWin(input: WinInput, rules: RuleConfig): boolean {
    return legalReadings(input, rules).length > 0;
}

/**
 * Kinds that would give a legal win, for a hand that is one tile short (`concealed` holds 3n + 1 tiles).
 * Used for the single-wait fan, and later for "can hu" checks and a ready (听) hint.
 */
export function findLegalWaits(concealed: KindCounts, exposed: readonly ExposedMeld[], rules: RuleConfig): TileKind[] {
    return findWaits(concealed, (completed, winningKind) => isLegalWin({ concealed: completed, exposed, winningKind, selfDraw: false }, rules));
}

/**
 * Scores a winning hand: tries every legal reading and keeps the one with the most fan.
 * Returns null when the hand isn't a legal win.
 */
export function evaluateWin(input: WinInput, rules: RuleConfig): WinEvaluation | null {
    if (input.concealed[input.winningKind] === 0) throw new RangeError('The concealed tiles must include the winning tile');
    const readings = legalReadings(input, rules);
    if (readings.length === 0) return null;

    const before = [...input.concealed];
    before[input.winningKind]--;
    const legalWaits = findLegalWaits(before, input.exposed, rules);

    let best: WinEvaluation | null = null;
    for (const reading of readings) {
        const context: WinContext = { ...reading, legalWaits };
        const fan = scoreFan(context, rules);
        const totalFan = fan.reduce((sum, item) => sum + item.fan, 0);
        if (best === null || totalFan > best.totalFan) best = { context, fan, totalFan };
    }
    return best;
}

export interface PaymentInput {
    winner: Seat;
    dealer: Seat;
    selfDraw: boolean;
    /** Who discarded the winning tile (or made the robbed kong). Required unless `selfDraw`. */
    discarder?: Seat;
    /** Fan of the winning hand, without the dealer bonus. */
    totalFan: number;
}

/** Who pays the winner, and how much (RULES.md §7.3). */
export function computePayments(input: PaymentInput, rules: RuleConfig): Payment[] {
    const { winner, dealer, selfDraw, discarder, totalFan } = input;
    if (!selfDraw && (discarder === undefined || discarder === winner))
        throw new RangeError('A win on a discard needs a discarder other than the winner');

    const others = SEATS.filter((seat) => seat !== winner);
    const payers = selfDraw || rules.discardPayment !== 'discarderOnly' ? others : [discarder as Seat];

    return payers.map((from): Payment => {
        const dealerBonus = winner === dealer || from === dealer;
        let fan = totalFan + (dealerBonus ? DEALER_BONUS_FAN : 0);
        if (!selfDraw && rules.discardPayment === 'discarderDouble' && from === discarder) fan += DISCARDER_DOUBLE_FAN;
        if (rules.maxFan !== null) fan = Math.min(fan, rules.maxFan);
        return { from, to: winner, fan, points: pointsForFan(fan), dealerBonus };
    });
}

function scoreFan(context: WinContext, rules: RuleConfig): FanItem[] {
    const items: FanItem[] = [];
    for (const rule of FAN_RULES) {
        const fan = rule.evaluate(context, rules);
        if (fan === 0) continue;
        const item: FanItem = { id: rule.id, label: rule.label, fan };
        if (rule.count) item.count = rule.count(context, rules);
        items.push(item);
    }
    return items;
}

function assertCompleteHand(concealed: KindCounts, exposed: readonly ExposedMeld[]): void {
    const expected = completeConcealedCount(exposed);
    const actual = totalTiles(concealed);
    if (actual !== expected)
        throw new RangeError(`With ${exposed.length} exposed melds a complete hand has ${expected} concealed tiles, got ${actual}`);
}
