import { winningTileRoles } from '../../hand-analyzer.js';
import type { FanRule } from '../rule-context.js';

const SINGLE_WAIT_FAN = 1;

/**
 * 1 fan when exactly one tile kind could have completed the hand as a legal win (单吊 / 夹 / 边).
 * With `singleWaitIncludesEdge` off, a win where the tile can only be read as an edge wait doesn't count.
 */
export const singleWaitFan: FanRule = {
    id: 'singleWait',
    label: 'Single-tile wait (单吊 / 夹 / 边)',
    evaluate: ({ legalWaits, decomposition, winningKind }, rules) => {
        if (legalWaits.length !== 1) return 0;
        if (rules.singleWaitIncludesEdge) return SINGLE_WAIT_FAN;
        const roles = winningTileRoles(decomposition, winningKind);
        return roles.some((role) => role !== 'edge') ? SINGLE_WAIT_FAN : 0;
    },
};
