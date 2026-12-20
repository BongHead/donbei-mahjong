import { isTerminalOrHonor } from '../../tiles.js';
import type { WinRequirement } from '../rule-context.js';

/** R3: at least one 1, 9, wind or dragon anywhere in the hand. */
export const terminalOrHonor: WinRequirement = {
    id: 'terminalOrHonor',
    label: 'A 1, 9, wind or dragon (幺九)',
    check: ({ allKinds }) => allKinds.some(isTerminalOrHonor),
};
