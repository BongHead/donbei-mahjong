import type { MeldView } from '@common/game/meld.js';
import type { RevealedHand } from '@common/game/scoring.js';
import type { ExposedMeld } from './melds.js';
import type { PlayerRoundState } from './round-state.js';
import { kindOf, toTile } from './tiles.js';

/** A meld as clients see it. An an gang is face down unless `reveal` (its owner, or the hand is over). */
export function toMeldView(meld: ExposedMeld, reveal: boolean): MeldView {
    const hidden = meld.type === 'anGang' && !reveal;
    const view: MeldView = { type: meld.type, tiles: hidden ? [] : meld.tiles.map(toTile) };
    if (hidden) view.hidden = true;
    if (meld.claimedTileId !== undefined) view.claimedTileId = meld.claimedTileId;
    if (meld.fromSeat !== undefined) view.fromSeat = meld.fromSeat;
    if (meld.specialSet) view.specialSet = meld.specialSet;
    return view;
}

/** A player's whole hand, revealed at the end of a hand. Concealed tiles are sorted by kind. */
export function revealHand(player: PlayerRoundState): RevealedHand {
    return {
        concealed: [...player.concealed].sort((a, b) => kindOf(a) - kindOf(b) || a - b).map(toTile),
        melds: player.melds.map((meld) => toMeldView(meld, true)),
    };
}
