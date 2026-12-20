import type { FanRule } from '../rule-context.js';

const PENG_PENG_HU_FAN = 3;

/** 3 fan when every meld is a ke, peng or gang (no sequences). First-turn special sets don't break it. */
export const pengPengHuFan: FanRule = {
    id: 'pengPengHu',
    label: 'All triplets (碰碰胡)',
    evaluate: ({ decomposition, exposed }) =>
        decomposition.melds.every((meld) => meld.type === 'ke') && exposed.every((meld) => meld.type !== 'chi') ? PENG_PENG_HU_FAN : 0,
};
