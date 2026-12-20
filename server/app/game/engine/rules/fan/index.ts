import type { FanRule } from '../rule-context.js';
import { anGangFan } from './an-gang.js';
import { gangFan } from './gang.js';
import { kouPaiFan } from './kou-pai.js';
import { pengPengHuFan } from './peng-peng-hu.js';
import { selfDrawFan } from './self-draw.js';
import { singleWaitFan } from './single-wait.js';
import { specialSetFan } from './special-set.js';

/**
 * Every source of fan in the winner's hand (RULES.md §7.2), in score-screen order. Add a rule here to score it.
 * The dealer's +1 is not here: it depends on who pays, so `computePayments` applies it.
 */
export const FAN_RULES: readonly FanRule[] = [gangFan, anGangFan, specialSetFan, kouPaiFan, singleWaitFan, pengPengHuFan, selfDrawFan];
