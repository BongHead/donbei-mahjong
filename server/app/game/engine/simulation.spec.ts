import type { LegalAction, PlayerAction } from '@common/game/actions.js';
import type { RuleConfig } from '@common/game/rule-config.js';
import { SEATS, type Seat } from '@common/game/seat.js';
import { legalActions } from './legal-actions.js';
import { matchApply, matchSettle, startMatch, startNextHand, type MatchState } from './match.js';
import { projectView } from './projection.js';
import { seededRng, type Rng } from './rng.js';
import type { RoundState } from './round-state.js';
import { pendingSeats } from './round.js';
import { rulesWith } from './testing/hand-builder.js';
import { countTiles, isSuited, kindOf, suitOf } from './tiles.js';
import { createWall, wallRemaining } from './wall.js';

/**
 * A simple greedy player, good enough to finish hands with wins as well as draws: always wins when it can, usually
 * claims (which opens the door and makes triplets), and discards its most isolated tile.
 */
function botAction(options: LegalAction[], round: RoundState, seat: Seat, rng: Rng): PlayerAction {
    const pick = <T>(items: readonly T[]): T => items[rng.nextInt(items.length)];
    const find = <T extends LegalAction['type']>(type: T) =>
        options.find((option) => option.type === type) as Extract<LegalAction, { type: T }> | undefined;
    if (find('hu')) return { type: 'hu' };
    const keen = rng.nextInt(5) > 0;
    const gang = find('mingGang') ?? find('peng');
    if (gang && keen) return { type: gang.type };
    const chi = find('chi');
    if (chi && keen) return { type: 'chi', tileIds: pick(chi.options) };
    if (find('pass')) return { type: 'pass' };

    const anGang = find('anGang');
    if (anGang && keen) return { type: 'anGang', kind: pick(anGang.kinds) };
    const buGang = find('buGang');
    if (buGang && keen) return { type: 'buGang', tileId: pick(buGang.tileIds) };
    const special = find('specialSet');
    if (special && keen) return { type: 'specialSet', set: pick(special.sets) };

    const ting = find('ting');
    const discard = find('discard') as Extract<LegalAction, { type: 'discard' }>;
    const counts = countTiles(round.players[seat].concealed);
    const usefulness = (id: number): number => {
        const kind = kindOf(id);
        let score = 3 * (counts[kind] - 1) + rng.nextInt(2);
        if (isSuited(kind)) {
            for (const [offset, weight] of [
                [-2, 1],
                [-1, 2],
                [1, 2],
                [2, 1],
            ]) {
                const other = kind + offset;
                if (other >= 0 && other < 27 && suitOf(other) === suitOf(kind) && counts[other] > 0) score += weight;
            }
        }
        return score;
    };
    const candidates = ting ? ting.tileIds : discard.tileIds;
    const tileId = [...candidates].sort((a, b) => usefulness(a) - usefulness(b))[0];
    return { type: ting ? 'ting' : 'discard', tileId };
}

function checkInvariants(round: RoundState): void {
    const ids = [
        ...round.players.flatMap((player) => [...player.concealed, ...player.discards, ...player.melds.flatMap((meld) => meld.tiles)]),
        ...round.wall.tiles.slice(round.wall.front, round.wall.back),
    ];
    // Every tile is somewhere, exactly once.
    expect(ids).toHaveLength(136);
    expect(new Set(ids).size).toBe(136);

    for (const seat of SEATS) {
        const player = round.players[seat];
        // Each meld fills one of the 4 slots (3 tiles), whatever its real size.
        const size = player.concealed.length + 3 * player.melds.length;
        const holdsExtra =
            round.phase === 'turn' && round.activeSeat === seat ? 1 : round.phase === 'robKongWindow' && round.claims?.fromSeat === seat ? 1 : 0;
        if (round.phase !== 'ended') expect(size).toBe(13 + holdsExtra);
        if (player.drawnTile !== null) expect(player.concealed).toContain(player.drawnTile);
    }
}

function playMatch(rules: RuleConfig, seed: number): { match: MatchState; steps: number } {
    const rng = seededRng(seed);
    let { match } = startMatch(rules, createWall(rng), (seed % 4) as 0 | 1 | 2 | 3);
    let steps = 0;
    while (match.phase !== 'matchOver') {
        if (match.phase === 'handOver') {
            match = startNextHand(match, createWall(rng)).match;
            continue;
        }
        const inWindow = match.round.phase !== 'turn';
        for (const seat of pendingSeats(match.round)) {
            const options = legalActions(match.round, seat, rules);
            expect(options.length).toBeGreaterThan(0);
            match = matchApply(match, seat, botAction(options, match.round, seat, rng)).match;
        }
        // Everyone in the window has answered (or nobody could claim): resolve it.
        if (inWindow && match.phase === 'playing') match = matchSettle(match, true).match;
        if (match.phase === 'playing') checkInvariants(match.round);
        steps++;
        if (steps > 10_000) throw new Error('Match did not finish');
    }
    return { match, steps };
}

describe('random play', () => {
    const variants: [string, RuleConfig][] = [
        ['default rules', rulesWith({ handsPerMatch: 6 })],
        ['all winners, no rob kong', rulesWith({ handsPerMatch: 6, multipleWinners: 'all', allowRobKong: false })],
        ['ready declaration required', rulesWith({ handsPerMatch: 6, requireTing: true })],
        ['an gang opens the door, all pay', rulesWith({ handsPerMatch: 6, anGangOpensDoor: true, discardPayment: 'allPay' })],
    ];

    it.each(variants)('keeps every tile accounted for and scores balanced (%s)', { timeout: 60_000 }, (_name, rules) => {
        let wins = 0;
        let draws = 0;
        for (let seed = 1; seed <= 6; seed++) {
            const { match } = playMatch(rules, seed);
            expect(match.history).toHaveLength(rules.handsPerMatch);
            expect(match.scores.reduce((sum, score) => sum + score, 0)).toBe(0);
            for (const result of match.history) {
                expect(result.scoreChanges.reduce((sum, change) => sum + change, 0)).toBe(0);
                if (result.outcome === 'win') wins++;
                else draws++;
            }
        }
        // The bots finish hands with wins, so the scoring path runs too. (Draws are covered by round.spec.)
        expect(wins).toBeGreaterThan(0);
        expect(wins + draws).toBe(6 * rules.handsPerMatch);
    });

    it('never shows a player another seat’s hidden tiles or the wall', () => {
        const rules = rulesWith({ handsPerMatch: 2 });
        const rng = seededRng(99);
        let { match } = startMatch(rules, createWall(rng));
        for (let step = 0; step < 400 && match.phase === 'playing'; step++) {
            for (const seat of SEATS) {
                const view = projectView(match, seat, {
                    gameId: 'g',
                    version: step,
                    deadline: null,
                    identities: [0, 1, 2, 3].map((n) => ({ userId: `u${n}`, displayName: `P${n}`, connected: true, points: 1000 })) as never,
                    readyForNext: [false, false, false, false],
                    matchSummary: null,
                });
                const visible = new Set<number>([
                    ...match.round.players[seat].concealed,
                    ...match.round.players.flatMap((player, owner) =>
                        player.melds.flatMap((meld) => (meld.type === 'anGang' && owner !== seat ? [] : meld.tiles)),
                    ),
                    ...match.round.players.flatMap((player) => player.discards),
                    ...(match.round.claims ? [match.round.claims.tileId] : []),
                ]);
                const shown = JSON.stringify({ ...view, rules: null, history: null }).match(/"id":\d+/g) ?? [];
                for (const entry of shown) expect(visible.has(Number(entry.slice(5)))).toBe(true);
                expect(view.wallRemaining).toBe(wallRemaining(match.round.wall));
                expect(view.myHand).toHaveLength(match.round.players[seat].concealed.length);
            }
            const [seat] = pendingSeats(match.round);
            if (seat === undefined) {
                match = matchSettle(match, true).match;
                continue;
            }
            match = matchApply(match, seat, botAction(legalActions(match.round, seat, rules), match.round, seat, rng)).match;
        }
    });
});
