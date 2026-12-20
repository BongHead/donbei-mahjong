import { opensDoor } from '../../melds.js';
import type { WinRequirement } from '../rule-context.js';

/**
 * R4: the door is open: at least one meld was shown before the winning tile.
 * The winning tile is never part of an exposed meld, so a claimed winning discard can't open the door.
 */
export const openDoor: WinRequirement = {
    id: 'openDoor',
    label: 'Door open (开门)',
    check: ({ exposed }, rules) => exposed.some((meld) => opensDoor(meld, rules)),
};
