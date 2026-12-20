import type { LegalAction, PlayerAction } from '@common/game/actions.js';
import type { PlayerView } from '@common/game/player-view.js';
import type { Seat } from '@common/game/seat.js';
import { COPIES_PER_KIND, TILE_KIND_COUNT, type TileId, type TileKind } from '@common/tiles/tile.js';
import { SPECIAL_SET_KINDS } from '../engine/legal-actions.js';
import type { ExposedMeld } from '../engine/melds.js';
import { findLegalWaits } from '../engine/scoring.js';
import { countTiles, isHonor, isTerminal, kindOf, rankOf } from '../engine/tiles.js';
import { distanceToWin, exposedProgress } from './hand-progress.js';

/**
 * The computer player. It decides from a `PlayerView` only: the same data a person in that seat sees, with no wall
 * order and no hidden tiles. It can't cheat, because nothing it shouldn't know ever reaches it.
 *
 * Every option is scored by the hand it leads to: how close that hand is to a legal win, how many unseen tiles would
 * improve it, how much it could pay, and how risky the discard is.
 */

/** One step closer to a win. Everything else is measured against this. */
const STEP = 100;
/** A closed door (no chi, peng or gang yet) can't win, so opening it is worth part of a step. */
const CLOSED_DOOR = 35;
/** Per live winning tile once ready. */
const LIVE_WAIT = 12;
const MAX_IMPROVEMENT = 90;
/** Peng peng hu is worth 3 fan (8 times the points), so it's worth being a little slower for. */
const PENG_PENG_HU = 80;
/** Locking the hand (扣牌) doubles a win but gives up improving it, so a bot wants at least this many live winning tiles. */
const KOU_PAI_MIN_WAITS = 3;
/** A gang adds fan and an extra draw. */
const GANG = 30;
const HIDDEN_GANG = 45;
const SPECIAL_SET = 40;
/** How much a fully dangerous discard costs: when ready, when building, and when too far behind to race. */
const DANGER = { ready: 25, building: 60, behind: 170 };
/** Tiles in the wall right after the deal. */
const FULL_WALL = 83;

type Find = <T extends LegalAction['type']>(type: T) => Extract<LegalAction, { type: T }> | undefined;

interface Option {
    action: PlayerAction;
    score: number;
}

/** What to do now, or null when it isn't this player's move. */
export function chooseAction(view: PlayerView): PlayerAction | null {
    if (view.legalActions.length === 0) return null;
    const find: Find = (type) => view.legalActions.find((action) => action.type === type) as never;
    if (find('hu')) return { type: 'hu' };
    const bot = new Thinking(view);
    return best(find('discard') ? bot.turnOptions(find) : bot.claimOptions(find)).action;
}

function best(options: Option[]): Option {
    return options.reduce((top, option) => (option.score > top.score ? option : top));
}

/** One decision: everything the player can see, and the scores of what they could do. */
class Thinking {
    private readonly hand: TileId[];
    private readonly melds: ExposedMeld[];
    /** Copies of each kind this player can't see: in the wall or in someone's hand. */
    private readonly unseen: number[];
    /** How dangerous each kind is to discard, 0 to about 1. */
    private readonly danger: number[];

    constructor(private readonly view: PlayerView) {
        this.hand = view.myHand.map((tile) => tile.id);
        this.melds = view.seats[view.mySeat].melds.map((meld) => ({ type: meld.type, tiles: meld.tiles.map((tile) => tile.id) }));
        const seen = new Set<TileId>(this.hand);
        for (const seat of view.seats) {
            for (const tile of [...seat.discards, ...seat.melds.flatMap((meld) => meld.tiles)]) seen.add(tile.id);
        }
        if (view.claimableTile) seen.add(view.claimableTile.tile.id);
        this.unseen = countTiles(seen).map((count) => COPIES_PER_KIND - count);
        this.danger = this.unseen.map((_, kind) => this.dangerOf(kind));
    }

    turnOptions(find: Find): Option[] {
        const ting = find('ting');
        // Locking the hand is the only way to win (报听), so take the widest wait that still has tiles.
        if (ting && this.view.rules.requireTing) {
            const widest = best(ting.tileIds.map((tileId) => ({ action: { type: 'ting', tileId }, score: this.liveWaits(tileId) })));
            if (widest.score > 0) return [widest];
        }

        const options = this.discardOptions(this.hand, this.melds, find('discard')?.tileIds);
        for (const kind of find('anGang')?.kinds ?? []) {
            const tiles = this.hand.filter((id) => kindOf(id) === kind);
            const score = this.scoreHand(this.without(tiles), [...this.melds, { type: 'anGang', tiles }]) + HIDDEN_GANG;
            options.push({ action: { type: 'anGang', kind }, score });
        }
        for (const tileId of find('buGang')?.tileIds ?? []) {
            const melds = this.melds.map((meld): ExposedMeld =>
                meld.type === 'peng' && kindOf(meld.tiles[0]) === kindOf(tileId) ? { type: 'buGang', tiles: [...meld.tiles, tileId] } : meld,
            );
            options.push({ action: { type: 'buGang', tileId }, score: this.scoreHand(this.without([tileId]), melds) + GANG });
        }
        for (const set of find('specialSet')?.sets ?? []) {
            const tiles = SPECIAL_SET_KINDS[set].map((kind) => this.hand.find((id) => kindOf(id) === kind) as TileId);
            const melds: ExposedMeld[] = [...this.melds, { type: 'specialSet', specialSet: set, tiles }];
            const rest = this.without(tiles);
            // The winds use an extra tile and draw a replacement; the dragons go straight to the discard.
            const score = set === 'winds' ? this.scoreHand(rest, melds) : best(this.discardOptions(rest, melds)).score;
            options.push({ action: { type: 'specialSet', set }, score: score + SPECIAL_SET });
        }

        const { action } = best(options);
        if (action.type === 'discard' && ting) {
            const tileId = ting.tileIds.find((id) => kindOf(id) === kindOf(action.tileId));
            if (tileId !== undefined && this.liveWaits(tileId) >= KOU_PAI_MIN_WAITS) return [{ action: { type: 'ting', tileId }, score: 0 }];
        }
        return options;
    }

    claimOptions(find: Find): Option[] {
        const options: Option[] = [{ action: { type: 'pass' }, score: this.scoreHand(this.hand, this.melds) }];
        const claimed = this.view.claimableTile?.tile.id;
        if (claimed === undefined) return options;
        const same = this.hand.filter((id) => kindOf(id) === kindOf(claimed));
        const claim = (type: 'chi' | 'peng', tiles: TileId[]): number =>
            best(this.discardOptions(this.without(tiles), [...this.melds, { type, tiles: [...tiles, claimed] }])).score;

        if (find('peng')) options.push({ action: { type: 'peng' }, score: claim('peng', same.slice(0, 2)) });
        if (find('mingGang')) {
            const melds: ExposedMeld[] = [...this.melds, { type: 'mingGang', tiles: [...same, claimed] }];
            options.push({ action: { type: 'mingGang' }, score: this.scoreHand(this.without(same), melds) + GANG });
        }
        for (const tileIds of find('chi')?.options ?? []) options.push({ action: { type: 'chi', tileIds }, score: claim('chi', tileIds) });
        return options;
    }

    /** Every different tile that could be thrown from `hand`, scored by what's left and by how risky it is. */
    private discardOptions(hand: TileId[], melds: ExposedMeld[], allowed: readonly TileId[] = hand): Option[] {
        const byKind = new Map(allowed.map((id) => [kindOf(id), id]));
        return [...byKind.values()].map((tileId): Option => {
            const rest = hand.filter((id) => id !== tileId);
            const { score, distance } = this.assess(rest, melds);
            const weight = distance <= 0 ? DANGER.ready : distance >= 3 ? DANGER.behind : DANGER.building;
            return { action: { type: 'discard', tileId }, score: score - weight * this.danger[kindOf(tileId)] };
        });
    }

    private scoreHand(hand: TileId[], melds: ExposedMeld[]): number {
        return this.assess(hand, melds).score;
    }

    /** Scores a hand that is waiting for its next tile (3n + 1 tiles). */
    private assess(hand: TileId[], melds: ExposedMeld[]): { score: number; distance: number } {
        const counts = countTiles(hand);
        const exposed = exposedProgress(melds, this.view.rules);
        const penalty = exposed.doorOpen ? 0 : CLOSED_DOOR;

        const evaluate = (tripletsOnly: boolean): { score: number; distance: number } => {
            const shape = distanceToWin(counts, exposed, tripletsOnly);
            if (shape <= 0 && exposed.doorOpen) {
                const live = findLegalWaits(counts, melds, this.view.rules).reduce((sum, kind) => sum + this.unseen[kind], 0);
                if (live > 0) return { score: live * LIVE_WAIT, distance: 0 };
            }
            // Ready-looking but unable to win (closed door, or the winning tiles are gone): still a step away.
            const distance = Math.max(shape, 1);
            let improving = 0;
            for (let kind = 0; kind < TILE_KIND_COUNT; kind++) {
                if (this.unseen[kind] === 0) continue;
                counts[kind]++;
                if (distanceToWin(counts, exposed, tripletsOnly) < shape) improving += this.unseen[kind];
                counts[kind]--;
            }
            return { score: Math.min(improving, MAX_IMPROVEMENT) - STEP * distance - penalty, distance };
        };

        const fast = evaluate(false);
        if (!exposed.onlyTriplets) return fast;
        const rich = evaluate(true);
        const { maxFan } = this.view.rules;
        rich.score += maxFan === null ? PENG_PENG_HU : (PENG_PENG_HU * Math.min(maxFan, 3)) / 3;
        return rich.score > fast.score ? rich : fast;
    }

    private liveWaits(discard: TileId): number {
        const counts = countTiles(this.without([discard]));
        return findLegalWaits(counts, this.melds, this.view.rules).reduce((sum, kind) => sum + this.unseen[kind], 0);
    }

    /** How likely a discard of `kind` is to give an opponent the win, judging by what's on the table. */
    private dangerOf(kind: TileKind): number {
        const unseen = this.unseen[kind];
        let shape = isHonor(kind) ? 0.6 : isTerminal(kind) ? 0.7 : rankOf(kind) === 2 || rankOf(kind) === 8 ? 0.85 : 1;
        // Few copies left: nobody can be waiting on it with a pair.
        shape *= 0.4 + 0.2 * Math.min(unseen, 3);

        let danger = 0;
        this.view.seats.forEach((seat, index) => {
            if (index === this.view.mySeat) return;
            const threw = seat.discards.some((tile) => tile.kind === kind);
            danger = Math.max(danger, this.threatFrom(index as Seat) * shape * (threw ? 0.35 : 1));
        });
        return danger;
    }

    /** How close an opponent seems to a win, 0 to 1. With a closed door they can't win at all. */
    private threatFrom(seat: Seat): number {
        const { melds, ting } = this.view.seats[seat];
        if (ting) return 1;
        const byMelds = [0, 0.2, 0.45, 0.8, 1][melds.length];
        const late = 1 - Math.min(this.view.wallRemaining / FULL_WALL, 1);
        return byMelds * (0.5 + 0.5 * late);
    }

    private without(tiles: readonly TileId[]): TileId[] {
        return this.hand.filter((id) => !tiles.includes(id));
    }
}
