import type { FanRule } from '../rule-context.js';

const FAN_PER_SET = 1;

/** 1 fan per first-turn special set (三元 dragons / 四喜 winds) laid down. */
export const specialSetFan: FanRule = {
    id: 'specialSet',
    label: 'First-turn dragons / winds (三元 / 四喜)',
    evaluate: ({ exposed }) => FAN_PER_SET * exposed.filter((meld) => meld.type === 'specialSet').length,
    count: ({ exposed }) => exposed.filter((meld) => meld.type === 'specialSet').length,
};
