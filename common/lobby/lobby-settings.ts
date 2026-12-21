import { DEFAULT_RULE_CONFIG, type RuleConfig } from '../game/rule-config.js';

/** The rule flags a host can change for their table (RULES.md §9). */
export type HouseRules = Omit<RuleConfig, 'handsPerMatch' | 'losersGangsScore'>;

export interface LobbySettings {
    handsPerMatch: number;
    /** Points every player gets when they first play in the lobby (RULES.md §8.1). */
    startingPoints: number;
    /** Seconds to act on your turn. null = no time limit. */
    discardSeconds: number | null;
    /** Seconds to claim a discard (hu, gang, peng, chi). null = no time limit. */
    claimSeconds: number | null;
    rules: HouseRules;
}

/** What a client sends when creating a lobby or changing its settings. Missing fields keep their current value. */
export interface LobbySettingsInput {
    handsPerMatch?: number;
    startingPoints?: number;
    discardSeconds?: number | null;
    claimSeconds?: number | null;
    rules?: Partial<HouseRules>;
}

export const DEFAULT_HOUSE_RULES: Readonly<HouseRules> = {
    multipleWinners: DEFAULT_RULE_CONFIG.multipleWinners,
    allowRobKong: DEFAULT_RULE_CONFIG.allowRobKong,
    anGangOpensDoor: DEFAULT_RULE_CONFIG.anGangOpensDoor,
    specialSetOpensDoor: DEFAULT_RULE_CONFIG.specialSetOpensDoor,
    specialSetCountsAsTriplet: DEFAULT_RULE_CONFIG.specialSetCountsAsTriplet,
    singleWaitIncludesEdge: DEFAULT_RULE_CONFIG.singleWaitIncludesEdge,
    discardPayment: DEFAULT_RULE_CONFIG.discardPayment,
    selfDrawFan: DEFAULT_RULE_CONFIG.selfDrawFan,
    maxFan: DEFAULT_RULE_CONFIG.maxFan,
    dealerKeepsOnDraw: DEFAULT_RULE_CONFIG.dealerKeepsOnDraw,
    dealerAfterWin: DEFAULT_RULE_CONFIG.dealerAfterWin,
    discardPile: DEFAULT_RULE_CONFIG.discardPile,
    kouPai: DEFAULT_RULE_CONFIG.kouPai,
    requireTing: DEFAULT_RULE_CONFIG.requireTing,
};

export const DEFAULT_LOBBY_SETTINGS: Readonly<LobbySettings> = {
    handsPerMatch: 8,
    startingPoints: 1000,
    discardSeconds: 20,
    claimSeconds: 8,
    rules: DEFAULT_HOUSE_RULES,
};

/** Allowed ranges. The server enforces them; the client offers the choices below. */
export const SETTING_LIMITS = {
    handsPerMatch: { min: 1, max: 32 },
    startingPoints: { min: 1, max: 1_000_000 },
    discardSeconds: { min: 5, max: 300 },
    claimSeconds: { min: 3, max: 120 },
    maxFan: { min: 1, max: 20 },
    selfDrawFan: { min: 0, max: 3 },
} as const;

export const HANDS_PER_MATCH_CHOICES = [1, 4, 8, 12, 16] as const;
export const STARTING_POINTS_CHOICES = [100, 500, 1000, 2000, 5000, 10_000, 50_000] as const;
export const DISCARD_SECONDS_CHOICES = [10, 15, 20, 30, 45, 60, 90, null] as const;
export const CLAIM_SECONDS_CHOICES = [5, 8, 10, 15, 20, 30, null] as const;
export const MAX_FAN_CHOICES = [null, 3, 4, 5, 6, 8] as const;
export const SELF_DRAW_FAN_CHOICES = [0, 1, 2] as const;
