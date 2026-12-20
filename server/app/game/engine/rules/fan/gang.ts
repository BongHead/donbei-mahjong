import type { FanRule } from '../rule-context.js';

const FAN_PER_GANG = 1;
const countGangs = (types: readonly string[]): number => types.filter((type) => type === 'mingGang' || type === 'buGang').length;

/** 1 fan per ming gang or bu gang in the winner's hand. */
export const gangFan: FanRule = {
    id: 'gang',
    label: 'Gang (明杠 / 补杠)',
    evaluate: ({ exposed }) => FAN_PER_GANG * countGangs(exposed.map((meld) => meld.type)),
    count: ({ exposed }) => countGangs(exposed.map((meld) => meld.type)),
};
