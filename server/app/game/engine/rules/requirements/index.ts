import type { WinRequirement } from '../rule-context.js';
import { hasTriplet } from './has-triplet.js';
import { openDoor } from './open-door.js';
import { terminalOrHonor } from './terminal-or-honor.js';
import { threeSuits } from './three-suits.js';

/** Every win must pass all of these (RULES.md §5.2). Add a requirement here to enforce it. */
export const REQUIREMENTS: readonly WinRequirement[] = [hasTriplet, threeSuits, terminalOrHonor, openDoor];
