import { DEFAULT_RULE_CONFIG, type RuleConfig } from '@common/game/rule-config.js';
import { SETTING_LIMITS, type HouseRules, type LobbySettings } from '@common/lobby/lobby-settings.js';
import { BadRequestException } from '@nestjs/common';

type Limit = { min: number; max: number };

const BOOLEAN_RULES = [
    'allowRobKong',
    'anGangOpensDoor',
    'specialSetOpensDoor',
    'specialSetCountsAsTriplet',
    'singleWaitIncludesEdge',
    'dealerKeepsOnDraw',
    'kouPai',
    'requireTing',
] as const satisfies readonly (keyof HouseRules)[];

const CHOICE_RULES = {
    multipleWinners: ['closestOnly', 'all'],
    discardPayment: ['discarderOnly', 'allPay', 'discarderDouble'],
    dealerAfterWin: ['rotate', 'winner'],
    discardPile: ['rows', 'heap'],
} as const satisfies Partial<Record<keyof HouseRules, readonly string[]>>;

/**
 * Applies a client's settings on top of `base`, checking every field. Unknown fields are ignored; anything out of
 * range is rejected with a message the player sees.
 */
export function parseLobbySettings(input: unknown, base: LobbySettings): LobbySettings {
    if (input === undefined || input === null) return structuredClone(base);
    if (typeof input !== 'object') throw new BadRequestException('Settings must be an object');
    const raw = input as Record<string, unknown>;
    const settings = structuredClone(base);

    if (raw['handsPerMatch'] !== undefined) settings.handsPerMatch = integer('handsPerMatch', raw['handsPerMatch'], SETTING_LIMITS.handsPerMatch);
    if (raw['startingPoints'] !== undefined)
        settings.startingPoints = integer('startingPoints', raw['startingPoints'], SETTING_LIMITS.startingPoints);
    if (raw['discardSeconds'] !== undefined)
        settings.discardSeconds = optionalInteger('discardSeconds', raw['discardSeconds'], SETTING_LIMITS.discardSeconds);
    if (raw['claimSeconds'] !== undefined) settings.claimSeconds = optionalInteger('claimSeconds', raw['claimSeconds'], SETTING_LIMITS.claimSeconds);

    const rules = raw['rules'];
    if (rules !== undefined) {
        if (rules === null || typeof rules !== 'object') throw new BadRequestException('rules must be an object');
        const rawRules = rules as Record<string, unknown>;
        for (const key of BOOLEAN_RULES) {
            const value = rawRules[key];
            if (value === undefined) continue;
            if (typeof value !== 'boolean') throw new BadRequestException(`${key} must be true or false`);
            settings.rules[key] = value;
        }
        for (const [key, choices] of Object.entries(CHOICE_RULES) as [keyof typeof CHOICE_RULES, readonly string[]][]) {
            const value = rawRules[key];
            if (value === undefined) continue;
            if (typeof value !== 'string' || !choices.includes(value)) throw new BadRequestException(`${key} must be one of ${choices.join(', ')}`);
            (settings.rules as Record<string, unknown>)[key] = value;
        }
        if (rawRules['selfDrawFan'] !== undefined)
            settings.rules.selfDrawFan = integer('selfDrawFan', rawRules['selfDrawFan'], SETTING_LIMITS.selfDrawFan);
        if (rawRules['maxFan'] !== undefined) settings.rules.maxFan = optionalInteger('maxFan', rawRules['maxFan'], SETTING_LIMITS.maxFan);
    }
    return settings;
}

/** The engine's rules for a game started from these lobby settings. */
export function ruleConfigFor(settings: LobbySettings): RuleConfig {
    return { ...DEFAULT_RULE_CONFIG, ...settings.rules, handsPerMatch: settings.handsPerMatch };
}

function integer(name: string, value: unknown, { min, max }: Limit): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
        throw new BadRequestException(`${name} must be a whole number from ${min} to ${max}`);
    }
    return value;
}

/** A whole number in range, or null for "none" (no time limit, no cap). */
function optionalInteger(name: string, value: unknown, limit: Limit): number | null {
    return value === null ? null : integer(name, value, limit);
}
