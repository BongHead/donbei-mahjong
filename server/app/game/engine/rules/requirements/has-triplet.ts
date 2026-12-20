import { isTripletMeld } from '../../melds.js';
import type { WinRequirement } from '../rule-context.js';

/** R1: at least one ke, peng or gang (concealed or exposed). */
export const hasTriplet: WinRequirement = {
    id: 'hasTriplet',
    label: 'At least one triplet (刻)',
    check: ({ decomposition, exposed }, rules) =>
        decomposition.melds.some((meld) => meld.type === 'ke') ||
        exposed.some((meld) => isTripletMeld(meld) || (meld.type === 'specialSet' && rules.specialSetCountsAsTriplet)),
};
