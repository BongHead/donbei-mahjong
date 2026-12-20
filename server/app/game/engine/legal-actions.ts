import type { LegalAction, SpecialSet } from '@common/game/actions.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import type { Seat } from '@common/game/seat.js';
import type { TileId, TileKind } from '@common/tiles/tile.js';
import type { ExposedMeld } from './melds.js';
import { nextSeat, type PlayerRoundState, type RoundState } from './round-state.js';
import { findLegalWaits, isLegalWin } from './scoring.js';
import { countTiles, DRAGON_KINDS, isSuited, kindOf, rankOf, suitOf, WIND_KINDS, type KindCounts } from './tiles.js';
import { wallRemaining } from './wall.js';

/** The kinds that make up each first-turn special set (RULES.md §6). */
export const SPECIAL_SET_KINDS: Record<SpecialSet, readonly TileKind[]> = { dragons: DRAGON_KINDS, winds: WIND_KINDS };

/** What `seat` may do right now. Empty when it isn't their move. */
export function legalActions(round: RoundState, seat: Seat, rules: RuleConfig): LegalAction[] {
    switch (round.phase) {
        case 'turn':
            return seat === round.activeSeat ? turnActions(round, round.players[seat], rules) : [];
        case 'claimWindow':
        case 'robKongWindow':
            return round.claims && round.claims.responses[seat] === null ? round.claims.options[seat] : [];
        case 'ended':
            return [];
    }
}

/** Whether the player can win right now with their drawn tile (自摸). */
export function canSelfDraw(round: RoundState, player: PlayerRoundState, rules: RuleConfig): boolean {
    if (round.turnKind !== 'draw' || player.drawnTile === null) return false;
    if (rules.requireTing && !player.ting) return false;
    return isLegalWin(
        { concealed: countTiles(player.concealed), exposed: player.melds, winningKind: kindOf(player.drawnTile), selfDraw: true },
        rules,
    );
}

/** Whether the player could win by taking `tileId` (a discard, or a tile added to a peng). */
export function canWinOnTile(player: PlayerRoundState, tileId: TileId, rules: RuleConfig): boolean {
    if (rules.requireTing && !player.ting) return false;
    const counts = countTiles(player.concealed);
    const kind = kindOf(tileId);
    if (counts[kind] >= 4) return false;
    counts[kind]++;
    return isLegalWin({ concealed: counts, exposed: player.melds, winningKind: kind, selfDraw: false }, rules);
}

/** Claims `seat` can make on a tile discarded by `discarder`. Includes `pass` whenever anything else is offered. */
export function claimOptions(round: RoundState, seat: Seat, discarder: Seat, tileId: TileId, rules: RuleConfig): LegalAction[] {
    if (seat === discarder) return [];
    const player = round.players[seat];
    const counts = countTiles(player.concealed);
    const kind = kindOf(tileId);
    const options: LegalAction[] = [];

    if (canWinOnTile(player, tileId, rules)) options.push({ type: 'hu' });
    if (!player.ting) {
        if (counts[kind] >= 3 && wallRemaining(round.wall) > 0) options.push({ type: 'mingGang' });
        if (counts[kind] >= 2) options.push({ type: 'peng' });
        if (seat === nextSeat(discarder)) {
            const chi = chiOptions(player.concealed, kind);
            if (chi.length > 0) options.push({ type: 'chi', options: chi });
        }
    }
    if (options.length > 0) options.push({ type: 'pass' });
    return options;
}

/** Hu options for the other players when `fromSeat` adds `tileId` to a peng (抢杠胡). */
export function robKongOptions(round: RoundState, seat: Seat, fromSeat: Seat, tileId: TileId, rules: RuleConfig): LegalAction[] {
    if (seat === fromSeat || !rules.allowRobKong) return [];
    return canWinOnTile(round.players[seat], tileId, rules) ? [{ type: 'hu' }, { type: 'pass' }] : [];
}

/** The pairs of tiles from `concealed` that make a sequence with a discard of `kind`. */
export function chiOptions(concealed: readonly TileId[], kind: TileKind): [TileId, TileId][] {
    if (!isSuited(kind)) return [];
    const rank = rankOf(kind) as number;
    const firstOfKind = (target: TileKind): TileId | undefined => concealed.find((id) => kindOf(id) === target);
    const options: [TileId, TileId][] = [];
    for (const [a, b] of [
        [-2, -1],
        [-1, 1],
        [1, 2],
    ]) {
        if (rank + a < 1 || rank + b > 9) continue;
        const first = firstOfKind(kind + a);
        const second = firstOfKind(kind + b);
        if (first !== undefined && second !== undefined && suitOf(kind + a) === suitOf(kind)) options.push([first, second]);
    }
    return options;
}

function turnActions(round: RoundState, player: PlayerRoundState, rules: RuleConfig): LegalAction[] {
    const actions: LegalAction[] = [];
    if (canSelfDraw(round, player, rules)) actions.push({ type: 'hu' });

    if (player.ting) {
        // A ready hand is locked: the player can only win or throw the tile they drew.
        const tile = player.drawnTile ?? player.concealed[player.concealed.length - 1];
        actions.push({ type: 'discard', tileIds: [tile] });
        return actions;
    }

    const counts = countTiles(player.concealed);
    const canReplace = wallRemaining(round.wall) > 0;
    if (round.turnKind === 'draw' && canReplace) {
        const anGang = counts.flatMap((count, kind) => (count === 4 ? [kind] : []));
        if (anGang.length > 0) actions.push({ type: 'anGang', kinds: anGang });
        const buGang = buGangTiles(player.concealed, player.melds);
        if (buGang.length > 0) actions.push({ type: 'buGang', tileIds: buGang });
    }
    if (!player.hasActed) {
        const sets = availableSpecialSets(counts, player.melds, canReplace);
        if (sets.length > 0) actions.push({ type: 'specialSet', sets });
    }

    const discardable = [...player.concealed];
    if (rules.kouPai || rules.requireTing) {
        const ting = discardable.filter((id) => leavesReadyHand(player, id, rules));
        if (ting.length > 0) actions.push({ type: 'ting', tileIds: ting });
    }
    actions.push({ type: 'discard', tileIds: discardable });
    return actions;
}

function buGangTiles(concealed: readonly TileId[], melds: readonly ExposedMeld[]): TileId[] {
    const pengKinds = new Set(melds.filter((meld) => meld.type === 'peng').map((meld) => kindOf(meld.tiles[0])));
    return concealed.filter((id) => pengKinds.has(kindOf(id)));
}

function availableSpecialSets(counts: KindCounts, melds: readonly ExposedMeld[], canReplace: boolean): SpecialSet[] {
    const laid = new Set(melds.flatMap((meld) => (meld.specialSet ? [meld.specialSet] : [])));
    return (['dragons', 'winds'] as const).filter(
        (set) => !laid.has(set) && SPECIAL_SET_KINDS[set].every((kind) => counts[kind] > 0) && (set === 'dragons' || canReplace),
    );
}

function leavesReadyHand(player: PlayerRoundState, discard: TileId, rules: RuleConfig): boolean {
    const counts = countTiles(player.concealed.filter((id) => id !== discard));
    return findLegalWaits(counts, player.melds, rules).length > 0;
}
