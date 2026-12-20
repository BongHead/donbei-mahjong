import type { FanRule } from '../rule-context.js';

/** Optional fan for winning on your own draw (自摸). 0 by default: see `selfDrawFan` in RULES.md §9. */
export const selfDrawFan: FanRule = {
    id: 'selfDraw',
    label: 'Self-draw (自摸)',
    evaluate: ({ selfDraw }, rules) => (selfDraw ? rules.selfDrawFan : 0),
};
