import type { LobbySettings } from '@common/lobby/lobby-settings';
import type { I18nService } from '@app/core/i18n/i18n.service';

/** A one-line description, e.g. "8 hands · 20s per turn · 1,000 points" or "4 hands · no time limit · 500 points". */
export function describeSettings(settings: LobbySettings, i18n: Pick<I18nService, 't'>): string {
    const turn = settings.discardSeconds === null ? i18n.t('settings.noTurnLimit') : i18n.t('settings.perTurn', { n: settings.discardSeconds });
    return i18n.t('settings.summary', { hands: settings.handsPerMatch, turn, points: settings.startingPoints.toLocaleString('en-US') });
}

/** Whether two settings are the same (to know when the host has unsaved changes). */
export function sameSettings(a: LobbySettings, b: LobbySettings): boolean {
    return canonical(a) === canonical(b);
}

/** JSON with sorted keys, so key order doesn't matter. */
function canonical(value: unknown): string {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return '{' + entries.map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}';
}
