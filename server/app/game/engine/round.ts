import type { LegalAction, PlayerAction, SpecialSet } from '@common/game/actions.js';
import type { GameEvent } from '@common/game/game-events.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import { SEATS, type PerSeat, type Seat } from '@common/game/seat.js';
import type { TileId, TileKind } from '@common/tiles/tile.js';
import { claimOptions, legalActions, robKongOptions, SPECIAL_SET_KINDS } from './legal-actions.js';
import type { ExposedMeld } from './melds.js';
import { toMeldView } from './views.js';
import { nextSeat, seatsAfter, type PendingClaims, type RoundState, type RoundWin } from './round-state.js';
import { computePayments, evaluateWin } from './scoring.js';
import { countTiles, kindOf, toTile } from './tiles.js';
import { drawBack, drawFront, wallRemaining } from './wall.js';

/** Thrown when a player tries something the rules don't allow right now. Nothing changes. */
export class IllegalActionError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'IllegalActionError';
    }
}

export interface RoundStep {
    round: RoundState;
    events: GameEvent[];
}

const CLAIM_PRIORITY: Partial<Record<LegalAction['type'], number>> = { hu: 3, mingGang: 2, peng: 2, chi: 1 };

/**
 * Applies one player's action and returns the new state. The input state is never modified.
 *
 * Claims (and passes) during a claim or rob-kong window are only recorded: call `settleClaims` to resolve the window
 * once everyone has answered or the timer runs out. `GameSession` controls that timing.
 */
export function applyAction(round: RoundState, seat: Seat, action: PlayerAction, rules: RuleConfig): RoundStep {
    const legal = legalActions(round, seat, rules);
    assertLegal(legal, action, seat);

    const next = structuredClone(round);
    const events: GameEvent[] = [];
    if (next.phase === 'claimWindow' || next.phase === 'robKongWindow') {
        (next.claims as PendingClaims).responses[seat] = action;
        return { round: next, events };
    }

    const player = next.players[seat];
    switch (action.type) {
        case 'discard':
        case 'ting':
            discard(next, seat, action.tileId, action.type === 'ting', rules, events);
            break;
        case 'hu':
            finishWithWins(next, [seat], null, player.drawnTile as TileId, false, rules);
            break;
        case 'anGang': {
            const tiles = removeKind(player.concealed, action.kind, 4);
            addMeld(next, seat, { type: 'anGang', tiles }, 'declared', events);
            replacementDraw(next, seat, events);
            break;
        }
        case 'buGang': {
            const robbers = SEATS.map((other) => robKongOptions(next, other, seat, action.tileId, rules));
            if (robbers.some((options) => options.length > 0)) {
                next.phase = 'robKongWindow';
                next.claims = {
                    tileId: action.tileId,
                    fromSeat: seat,
                    options: robbers as PerSeat<LegalAction[]>,
                    responses: [null, null, null, null],
                };
            } else {
                completeBuGang(next, seat, action.tileId, events);
            }
            break;
        }
        case 'specialSet':
            laySpecialSet(next, seat, action.set, events);
            break;
        default:
            throw new IllegalActionError(`Unexpected ${action.type} during a turn`);
    }
    return { round: next, events };
}

/** Whether the open window can be resolved: nobody still thinking could beat (or join) the best claim so far. */
export function isClaimWindowDecided(round: RoundState, rules: RuleConfig): boolean {
    const claims = round.claims;
    if (!claims) return false;
    const rank = (seat: Seat, type: string): number =>
        (CLAIM_PRIORITY[type as LegalAction['type']] ?? 0) * 10 + (3 - distance(claims.fromSeat, seat));

    let best = 0;
    for (const seat of SEATS) {
        const response = claims.responses[seat];
        if (response && response.type !== 'pass') best = Math.max(best, rank(seat, response.type));
    }
    for (const seat of SEATS) {
        if (claims.responses[seat] !== null || claims.options[seat].length === 0) continue;
        const canHu = claims.options[seat].some((option) => option.type === 'hu');
        if (canHu && rules.multipleWinners === 'all') return false;
        const potential = Math.max(...claims.options[seat].map((option) => rank(seat, option.type)));
        if (potential > best) return false;
    }
    return true;
}

/**
 * Resolves the claim or rob-kong window if it is decided, or always when `force` is set (the timer ran out:
 * anyone who hasn't answered passes). Returns the state unchanged when there is nothing to settle.
 */
export function settleClaims(round: RoundState, rules: RuleConfig, force = false): RoundStep {
    if (!round.claims || (!force && !isClaimWindowDecided(round, rules))) return { round, events: [] };

    const next = structuredClone(round);
    const claims = next.claims as PendingClaims;
    const events: GameEvent[] = [];
    const robbing = next.phase === 'robKongWindow';
    const responders = seatsAfter(claims.fromSeat).filter((seat) => claims.responses[seat] && claims.responses[seat]?.type !== 'pass');
    const byType = (type: string): Seat[] => responders.filter((seat) => claims.responses[seat]?.type === type);
    next.claims = null;

    const hu = byType('hu');
    if (hu.length > 0) {
        const winners = rules.multipleWinners === 'all' ? hu : [hu[0]];
        if (robbing) {
            const maker = next.players[claims.fromSeat];
            maker.concealed = maker.concealed.filter((id) => id !== claims.tileId);
        } else {
            removeLastDiscard(next, claims.fromSeat, claims.tileId);
        }
        finishWithWins(next, winners, claims.fromSeat, claims.tileId, robbing, rules);
        return { round: next, events };
    }

    if (robbing) {
        next.phase = 'turn';
        completeBuGang(next, claims.fromSeat, claims.tileId, events);
        return { round: next, events };
    }

    const [pengOrGang] = [...byType('mingGang'), ...byType('peng')];
    const [chi] = byType('chi');
    if (pengOrGang !== undefined) {
        const type = claims.responses[pengOrGang]?.type as 'peng' | 'mingGang';
        const own = removeKind(next.players[pengOrGang].concealed, kindOf(claims.tileId), type === 'peng' ? 2 : 3);
        claimDiscard(next, pengOrGang, claims, { type, tiles: [...own, claims.tileId] }, events);
        if (type === 'mingGang') replacementDraw(next, pengOrGang, events);
    } else if (chi !== undefined) {
        const response = claims.responses[chi] as Extract<PlayerAction, { type: 'chi' }>;
        const player = next.players[chi];
        player.concealed = player.concealed.filter((id) => !response.tileIds.includes(id));
        const tiles = [...response.tileIds, claims.tileId].sort((a, b) => kindOf(a) - kindOf(b));
        claimDiscard(next, chi, claims, { type: 'chi', tiles }, events);
    } else {
        drawForTurn(next, nextSeat(claims.fromSeat), events);
    }
    return { round: next, events };
}

/** Applies an action, then settles the window right away if it is decided. Handy for tests and bots. */
export function applyAndSettle(round: RoundState, seat: Seat, action: PlayerAction, rules: RuleConfig): RoundStep {
    const first = applyAction(round, seat, action, rules);
    const second = settleClaims(first.round, rules);
    return { round: second.round, events: [...first.events, ...second.events] };
}

/** Seats that still have to act. */
export function pendingSeats(round: RoundState): Seat[] {
    if (round.phase === 'turn') return [round.activeSeat];
    if (round.claims) return SEATS.filter((seat) => round.claims?.responses[seat] === null && (round.claims?.options[seat].length ?? 0) > 0);
    return [];
}

/** What happens when a player's timer runs out: pass on claims, otherwise discard the drawn tile (or the last tile). */
export function timeoutAction(round: RoundState, seat: Seat): PlayerAction {
    if (round.phase !== 'turn') return { type: 'pass' };
    const player = round.players[seat];
    return { type: 'discard', tileId: player.drawnTile ?? player.concealed[player.concealed.length - 1] };
}

function assertLegal(legal: LegalAction[], action: PlayerAction, seat: Seat): void {
    const match = legal.find((option) => option.type === action.type);
    const fail = (): never => {
        throw new IllegalActionError(`Seat ${seat} cannot ${action.type} now`);
    };
    if (!match) fail();
    switch (action.type) {
        case 'discard':
        case 'ting':
            if (!(match as { tileIds: TileId[] }).tileIds.includes(action.tileId)) fail();
            break;
        case 'buGang':
            if (!(match as { tileIds: TileId[] }).tileIds.includes(action.tileId)) fail();
            break;
        case 'anGang':
            if (!(match as { kinds: TileKind[] }).kinds.includes(action.kind)) fail();
            break;
        case 'specialSet':
            if (!(match as { sets: SpecialSet[] }).sets.includes(action.set)) fail();
            break;
        case 'chi': {
            const wanted = [...action.tileIds].sort((a, b) => a - b).join();
            const options = (match as { options: [TileId, TileId][] }).options.map((pair) => [...pair].sort((a, b) => a - b).join());
            if (!options.includes(wanted)) fail();
            break;
        }
        default:
            break;
    }
}

function discard(round: RoundState, seat: Seat, tileId: TileId, ting: boolean, rules: RuleConfig, events: GameEvent[]): void {
    const player = round.players[seat];
    player.concealed = player.concealed.filter((id) => id !== tileId);
    player.discards.push(tileId);
    player.drawnTile = null;
    player.hasActed = true;
    events.push({ type: 'discarded', seat, tile: toTile(tileId) });
    if (ting) {
        player.ting = true;
        events.push({ type: 'tingDeclared', seat });
    }
    // The window always opens, even when nobody can claim: GameSession keeps it open for a moment
    // so that a quick next draw doesn't reveal that nobody could claim (ARCHITECTURE.md §5.4).
    round.phase = 'claimWindow';
    round.claims = {
        tileId,
        fromSeat: seat,
        options: SEATS.map((other) => claimOptions(round, other, seat, tileId, rules)) as PerSeat<LegalAction[]>,
        responses: [null, null, null, null],
    };
}

function drawForTurn(round: RoundState, seat: Seat, events: GameEvent[]): void {
    if (wallRemaining(round.wall) === 0) {
        round.phase = 'ended';
        round.outcome = { kind: 'draw', wins: [] };
        return;
    }
    const { tileId, wall } = drawFront(round.wall);
    round.wall = wall;
    const player = round.players[seat];
    player.concealed.push(tileId);
    player.drawnTile = tileId;
    round.phase = 'turn';
    round.activeSeat = seat;
    round.turnKind = 'draw';
    events.push({ type: 'drew', seat, fromBack: false });
}

function replacementDraw(round: RoundState, seat: Seat, events: GameEvent[]): void {
    const { tileId, wall } = drawBack(round.wall);
    round.wall = wall;
    const player = round.players[seat];
    player.concealed.push(tileId);
    player.drawnTile = tileId;
    round.phase = 'turn';
    round.activeSeat = seat;
    round.turnKind = 'draw';
    events.push({ type: 'drew', seat, fromBack: true });
}

function claimDiscard(round: RoundState, seat: Seat, claims: PendingClaims, meld: ExposedMeld, events: GameEvent[]): void {
    removeLastDiscard(round, claims.fromSeat, claims.tileId);
    meld.claimedTileId = claims.tileId;
    meld.fromSeat = claims.fromSeat;
    const player = round.players[seat];
    player.hasActed = true;
    player.drawnTile = null;
    round.phase = 'turn';
    round.activeSeat = seat;
    round.turnKind = 'claim';
    addMeld(round, seat, meld, 'claimed', events);
}

function completeBuGang(round: RoundState, seat: Seat, tileId: TileId, events: GameEvent[]): void {
    const player = round.players[seat];
    player.concealed = player.concealed.filter((id) => id !== tileId);
    const peng = player.melds.find((meld) => meld.type === 'peng' && kindOf(meld.tiles[0]) === kindOf(tileId)) as ExposedMeld;
    peng.type = 'buGang';
    peng.tiles.push(tileId);
    events.push({ type: 'declared', seat, meld: toMeldView(peng, true) });
    replacementDraw(round, seat, events);
}

function laySpecialSet(round: RoundState, seat: Seat, set: SpecialSet, events: GameEvent[]): void {
    const player = round.players[seat];
    const tiles = SPECIAL_SET_KINDS[set].map((kind) => removeKind(player.concealed, kind, 1)[0]);
    if (player.drawnTile !== null && tiles.includes(player.drawnTile)) player.drawnTile = null;
    addMeld(round, seat, { type: 'specialSet', specialSet: set, tiles }, 'declared', events);
    // Four winds use one extra tile, like a gang, so the player draws a replacement (RULES.md §6).
    if (set === 'winds') replacementDraw(round, seat, events);
}

function addMeld(round: RoundState, seat: Seat, meld: ExposedMeld, event: 'claimed' | 'declared', events: GameEvent[]): void {
    round.players[seat].melds.push(meld);
    events.push({ type: event, seat, meld: toMeldView(meld, true) });
}

function finishWithWins(round: RoundState, winners: Seat[], discarder: Seat | null, tileId: TileId, robKong: boolean, rules: RuleConfig): void {
    const selfDraw = discarder === null;
    const wins = winners.map((winner): RoundWin => {
        const player = round.players[winner];
        const counts = countTiles(player.concealed);
        if (!selfDraw) counts[kindOf(tileId)]++;
        const evaluation = evaluateWin(
            { concealed: counts, exposed: player.melds, winningKind: kindOf(tileId), selfDraw, declaredReady: player.ting },
            rules,
        );
        if (!evaluation) throw new Error(`Seat ${winner} declared hu on a hand that is not a legal win`);
        const payments = computePayments(
            { winner, dealer: round.dealer, selfDraw, discarder: discarder ?? undefined, totalFan: evaluation.totalFan },
            rules,
        );
        return { winner, discarder, selfDraw, robKong, winningTileId: tileId, evaluation, payments };
    });
    round.phase = 'ended';
    round.claims = null;
    round.outcome = { kind: 'win', wins };
}

function removeLastDiscard(round: RoundState, seat: Seat, tileId: TileId): void {
    const discards = round.players[seat].discards;
    const index = discards.lastIndexOf(tileId);
    if (index !== -1) discards.splice(index, 1);
}

/** Removes `count` tiles of `kind` from `tiles` (in place) and returns them. */
function removeKind(tiles: TileId[], kind: TileKind, count: number): TileId[] {
    const removed: TileId[] = [];
    for (let i = tiles.length - 1; i >= 0 && removed.length < count; i--) {
        if (kindOf(tiles[i]) === kind) removed.push(...tiles.splice(i, 1));
    }
    if (removed.length !== count) throw new Error(`Expected ${count} tiles of kind ${kind}, found ${removed.length}`);
    return removed.reverse();
}

function distance(from: Seat, to: Seat): number {
    return (to - from + 4) % 4;
}
