import type { PlayerAction } from '@common/game/actions.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import type { PerSeat, Seat } from '@common/game/seat.js';
import { TILE_COUNT, type TileId, type TileKind } from '@common/tiles/tile.js';
import type { ExposedMeld } from '../melds.js';
import { parseKinds } from '../notation.js';
import { seededRng, shuffle } from '../rng.js';
import type { PlayerRoundState, RoundState } from '../round-state.js';
import { applyAndSettle, type RoundStep } from '../round.js';
import { kindOf } from '../tiles.js';
import { meld as buildMeld, rulesWith } from './hand-builder.js';

/**
 * Test-only: builds a round in the middle of play from tile notation, so each test can set up exactly the
 * situation it needs. Tiles not placed anywhere go into the wall (`wallFront` first, `wallBack` last).
 */
export interface SeatSpec {
    concealed: string;
    melds?: string[];
    discards?: string;
    /** Defaults to true (mid-hand). Set false to test first-turn special sets. */
    hasActed?: boolean;
    ting?: boolean;
}

export interface RoundSpec {
    players: PerSeat<SeatSpec>;
    dealer?: Seat;
    /** Whose turn it is. Defaults to the dealer. Their last concealed tile is their drawn tile. */
    active?: Seat;
    turnKind?: 'draw' | 'claim';
    wallFront?: string;
    wallBack?: string;
    seed?: number;
}

/** Filler hands with no honors and no pairs, for seats a test doesn't care about. */
export const FILLER: PerSeat<string> = [
    '1w 4w 7w 1t 4t 7t 1b 4b 7b 9w 9t 9b 5w',
    '2w 5w 8w 2t 5t 8t 2b 5b 8b 9w 9t 9b 4w',
    '3w 6w 9w 3t 6t 9t 3b 6b 9b 1w 1t 1b 5b',
    '2w 3w 6w 2t 3t 6t 2b 3b 6b 7w 7t 7b 8w',
];

export function buildRound(spec: RoundSpec): RoundState {
    const used = new Map<TileKind, number>();
    const take = (kind: TileKind): TileId => {
        const copy = used.get(kind) ?? 0;
        if (copy >= 4) throw new RangeError(`Test round uses more than 4 tiles of kind ${kind}`);
        used.set(kind, copy + 1);
        return kind * 4 + copy;
    };
    const dealer = spec.dealer ?? 0;
    const active = spec.active ?? dealer;
    const turnKind = spec.turnKind ?? 'draw';

    const players = spec.players.map((seatSpec, seat): PlayerRoundState => {
        const melds: ExposedMeld[] = (seatSpec.melds ?? []).map((meldSpec) => {
            const meld = buildMeld(meldSpec);
            meld.tiles = meld.tiles.map((id) => take(kindOf(id)));
            return meld;
        });
        const concealed = parseKinds(seatSpec.concealed).map(take);
        const expected = 13 - 3 * melds.length + (seat === active && turnKind === 'draw' ? 1 : 0);
        if (concealed.length !== expected) throw new RangeError(`Seat ${seat} needs ${expected} concealed tiles, got ${concealed.length}`);
        return {
            concealed,
            drawnTile: seat === active && turnKind === 'draw' ? concealed[concealed.length - 1] : null,
            melds,
            discards: parseKinds(seatSpec.discards ?? '').map(take),
            hasActed: seatSpec.hasActed ?? true,
            ting: seatSpec.ting ?? false,
        };
    }) as PerSeat<PlayerRoundState>;

    const front = parseKinds(spec.wallFront ?? '').map(take);
    const back = parseKinds(spec.wallBack ?? '').map(take);
    const placed = new Set([...players.flatMap((p) => [...p.concealed, ...p.discards, ...p.melds.flatMap((m) => m.tiles)]), ...front, ...back]);
    const rest = shuffle(
        Array.from({ length: TILE_COUNT }, (_, id) => id).filter((id) => !placed.has(id)),
        seededRng(spec.seed ?? 1),
    );
    const inHands = TILE_COUNT - front.length - rest.length - back.length;
    const wallTiles = [...Array.from({ length: inHands }, () => -1), ...front, ...rest, ...back.reverse()];

    return {
        handNumber: 1,
        dealer,
        wall: { tiles: wallTiles, front: inHands, back: TILE_COUNT },
        players,
        phase: 'turn',
        activeSeat: active,
        turnKind,
        claims: null,
        outcome: null,
    };
}

/** The id of a tile of `kind` (notation, e.g. `5z`) in the seat's concealed tiles. */
export function tileIn(round: RoundState, seat: Seat, notation: string): TileId {
    const [kind] = parseKinds(notation);
    const id = round.players[seat].concealed.find((tile) => kindOf(tile) === kind);
    if (id === undefined) throw new RangeError(`Seat ${seat} holds no ${notation}`);
    return id;
}

/** Applies a sequence of actions with `applyAndSettle`, returning the final step. */
export function play(round: RoundState, moves: [Seat, PlayerAction][], rules: RuleConfig = rulesWith()): RoundStep {
    let step: RoundStep = { round, events: [] };
    for (const [seat, action] of moves) {
        const next = applyAndSettle(step.round, seat, action, rules);
        step = { round: next.round, events: [...step.events, ...next.events] };
    }
    return step;
}

export function discardOf(round: RoundState, seat: Seat, notation: string): [Seat, PlayerAction] {
    return [seat, { type: 'discard', tileId: tileIn(round, seat, notation) }];
}
