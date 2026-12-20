import { SUITS } from '@common/tiles/tile.js';
import { suitOf } from '../../tiles.js';
import type { WinRequirement } from '../rule-context.js';

/** R2: the hand holds wan, tiao and bing. */
export const threeSuits: WinRequirement = {
    id: 'threeSuits',
    label: 'All three suits (万条饼)',
    check: ({ allKinds }) => {
        const suits = new Set(allKinds.map(suitOf));
        return SUITS.every((suit) => suits.has(suit));
    },
};
