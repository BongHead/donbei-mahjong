import { DEFAULT_RULE_CONFIG } from '@common/game/rule-config.js';
import { DEFAULT_LOBBY_SETTINGS } from '@common/lobby/lobby-settings.js';
import { BadRequestException } from '@nestjs/common';
import { parseLobbySettings, ruleConfigFor } from './lobby-settings.js';

describe('lobby settings', () => {
    it('uses the base settings for missing input', () => {
        expect(parseLobbySettings(undefined, DEFAULT_LOBBY_SETTINGS)).toEqual(DEFAULT_LOBBY_SETTINGS);
        expect(parseLobbySettings({}, DEFAULT_LOBBY_SETTINGS)).toEqual(DEFAULT_LOBBY_SETTINGS);
    });

    it('accepts no time limit and custom rules, keeping everything else', () => {
        const settings = parseLobbySettings(
            { discardSeconds: null, claimSeconds: 15, rules: { discardPayment: 'allPay', maxFan: 6, requireTing: true } },
            DEFAULT_LOBBY_SETTINGS,
        );
        expect(settings.discardSeconds).toBeNull();
        expect(settings.claimSeconds).toBe(15);
        expect(settings.handsPerMatch).toBe(8);
        expect(settings.rules).toEqual({ ...DEFAULT_LOBBY_SETTINGS.rules, discardPayment: 'allPay', maxFan: 6, requireTing: true });
    });

    it('merges onto the current settings when updating', () => {
        const current = parseLobbySettings({ handsPerMatch: 4, startingPoints: 500, rules: { allowRobKong: false } }, DEFAULT_LOBBY_SETTINGS);
        const updated = parseLobbySettings({ rules: { selfDrawFan: 1 } }, current);
        expect(updated.handsPerMatch).toBe(4);
        expect(updated.startingPoints).toBe(500);
        expect(updated.rules.allowRobKong).toBe(false);
        expect(updated.rules.selfDrawFan).toBe(1);
    });

    it('does not change the base object', () => {
        const base = structuredClone(DEFAULT_LOBBY_SETTINGS);
        parseLobbySettings({ rules: { maxFan: 3 } }, base);
        expect(base).toEqual(DEFAULT_LOBBY_SETTINGS);
    });

    it.each([
        [{ handsPerMatch: 0 }],
        [{ handsPerMatch: 2.5 }],
        [{ handsPerMatch: null }],
        [{ startingPoints: 0 }],
        [{ startingPoints: 2_000_000 }],
        [{ discardSeconds: 2 }],
        [{ discardSeconds: '20' }],
        [{ claimSeconds: 999 }],
        [{ rules: { discardPayment: 'nobody' } }],
        [{ rules: { allowRobKong: 'yes' } }],
        [{ rules: { maxFan: 0 } }],
        [{ rules: { selfDrawFan: -1 } }],
        [{ rules: 'strict' }],
        ['fast'],
    ])('rejects %j', (input) => {
        expect(() => parseLobbySettings(input, DEFAULT_LOBBY_SETTINGS)).toThrow(BadRequestException);
    });

    it('accepts who deals after a win and rejects anything else', () => {
        expect(parseLobbySettings({ rules: { dealerAfterWin: 'winner' } }, DEFAULT_LOBBY_SETTINGS).rules.dealerAfterWin).toBe('winner');
        expect(() => parseLobbySettings({ rules: { dealerAfterWin: 'loser' } }, DEFAULT_LOBBY_SETTINGS)).toThrow(
            'dealerAfterWin must be one of rotate, winner',
        );
    });

    it('accepts how discards are shown and rejects anything else', () => {
        expect(parseLobbySettings({ rules: { discardPile: 'heap' } }, DEFAULT_LOBBY_SETTINGS).rules.discardPile).toBe('heap');
        expect(() => parseLobbySettings({ rules: { discardPile: 'tower' } }, DEFAULT_LOBBY_SETTINGS)).toThrow(
            'discardPile must be one of rows, heap',
        );
    });

    it('ignores fields it does not know', () => {
        expect(parseLobbySettings({ cheat: true, rules: { losersGangsScore: true } }, DEFAULT_LOBBY_SETTINGS)).toEqual(DEFAULT_LOBBY_SETTINGS);
    });

    it('builds the engine rules from the settings', () => {
        const settings = parseLobbySettings({ handsPerMatch: 4, rules: { multipleWinners: 'all' } }, DEFAULT_LOBBY_SETTINGS);
        expect(ruleConfigFor(settings)).toEqual({ ...DEFAULT_RULE_CONFIG, handsPerMatch: 4, multipleWinners: 'all' });
    });
});
