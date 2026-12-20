import type { FanRule } from '../rule-context.js';

const FAN_PER_AN_GANG = 2;

/** 2 fan per an gang (hidden kong) in the winner's hand. */
export const anGangFan: FanRule = {
    id: 'anGang',
    label: 'Hidden gang (暗杠)',
    evaluate: ({ exposed }) => FAN_PER_AN_GANG * exposed.filter((meld) => meld.type === 'anGang').length,
    count: ({ exposed }) => exposed.filter((meld) => meld.type === 'anGang').length,
};
