import type { FanRule } from '../rule-context.js';

const KOU_PAI_FAN = 1;

/** 1 fan for a win after locking the hand one tile away from it (扣牌). */
export const kouPaiFan: FanRule = {
    id: 'kouPai',
    label: 'Kou pai (扣牌)',
    evaluate: ({ declaredReady }, rules) => (declaredReady && rules.kouPai ? KOU_PAI_FAN : 0),
};
