import { DEFAULT_LOBBY_SETTINGS, type LobbySettings } from '@common/lobby/lobby-settings.js';
import type { GameViewMessage } from '@common/socket-events/payloads.js';
import { ruleConfigFor } from '@app/lobby/lobby-settings.js';
import { parseKinds } from './engine/notation.js';
import { seededRng } from './engine/rng.js';
import { FILLER } from './engine/testing/round-builder.js';
import { createRiggedWall } from './engine/wall.js';
import type { GameTiming } from './game-config.js';
import { GameSession, type GamePlayer } from './game-session.js';

const TIMING: GameTiming = {
    graceMs: 0,
    minClaimWindowMs: 100,
    disconnectedMs: 1000,
    handOverMs: 1000,
    abandonMs: 600_000,
    botTurnMs: 500,
    botClaimMs: 50,
    autoDiscardMs: 300,
};
const PLAYERS: [GamePlayer, GamePlayer, GamePlayer, GamePlayer] = [0, 1, 2, 3].map((n) => ({
    userId: `u${n}`,
    displayName: `P${n}`,
    points: 1000,
})) as never;
const MINUTES = 60_000;

/** Seat 0 deals and holds 5z as its drawn tile; seat 2 holds a pair of 5z, so it can peng that discard. */
const riggedWall = () =>
    createRiggedWall(parseKinds(`${FILLER[0]} ${FILLER[1]} 3w 6w 9w 3t 6t 9t 3b 6b 9b 1w 1t 5z 5z ${FILLER[3]} 5z`), [], seededRng(1));

function startSession(settings: Partial<LobbySettings>, bots: number[] = []) {
    const messages: GameViewMessage[] = [];
    const fullSettings = { ...DEFAULT_LOBBY_SETTINGS, handsPerMatch: 1, ...settings };
    const session = new GameSession({
        id: 'game',
        lobbyId: 'lobby',
        players: PLAYERS.map((player, seat) => ({ ...player, isBot: bots.includes(seat) })) as typeof PLAYERS,
        rules: ruleConfigFor(fullSettings),
        settings: fullSettings,
        timing: TIMING,
        newWall: riggedWall,
        send: (userId, message) => {
            if (userId === 'u0') messages.push(message);
        },
        onFinished: () => undefined,
    });
    const view = () => session.viewFor(0);
    const discardDrawn = () => session.act('u0', view().version, { type: 'discard', tileId: session.state.round.players[0].drawnTile as number });
    return { session, messages, view, discardDrawn };
}

describe('GameSession timers', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-18T00:00:00Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('shows a countdown and plays automatically when the turn time runs out', () => {
        const { session, view } = startSession({ discardSeconds: 5 });
        expect(view().deadline).toBe(Date.now() + 5000);
        vi.advanceTimersByTime(4900);
        expect(view().phase).toBe('turn');
        vi.advanceTimersByTime(200);
        expect(session.state.round.players[0].discards).toHaveLength(1);
        session.dispose();
    });

    it('waits as long as needed when there is no turn time limit', () => {
        const { session, view } = startSession({ discardSeconds: null });
        expect(view().deadline).toBeNull();
        const version = view().version;
        vi.advanceTimersByTime(30 * MINUTES);
        expect(view().version).toBe(version);
        expect(view().activeSeat).toBe(0);
        session.dispose();
    });

    it('still plays for a disconnected player when there is no time limit', () => {
        const { session } = startSession({ discardSeconds: null });
        session.setAway('u0', true);
        vi.advanceTimersByTime(TIMING.disconnectedMs + 10);
        expect(session.state.round.players[0].discards).toHaveLength(1);
        session.dispose();
    });

    it('keeps a claim window open with no claim time limit, until the player disconnects', () => {
        const { session, view, discardDrawn } = startSession({ discardSeconds: null, claimSeconds: null });
        discardDrawn();
        expect(view().phase).toBe('claimWindow');
        expect(view().deadline).toBeNull();

        vi.advanceTimersByTime(30 * MINUTES);
        expect(view().phase).toBe('claimWindow');

        session.setAway('u2', true);
        vi.advanceTimersByTime(TIMING.disconnectedMs + 10);
        // The bot answered for them, so the game goes on.
        expect(view().phase).toBe('turn');
        session.dispose();
    });

    it('closes a claim window when the claim time runs out', () => {
        const { session, view, discardDrawn } = startSession({ discardSeconds: null, claimSeconds: 3 });
        discardDrawn();
        expect(view().deadline).toBe(Date.now() + 3000);
        vi.advanceTimersByTime(3010);
        expect(view().phase).toBe('turn');
        expect(view().activeSeat).toBe(1);
        session.dispose();
    });

    it('uses the lobby’s house rules', () => {
        const { session, view } = startSession({ rules: { ...DEFAULT_LOBBY_SETTINGS.rules, requireTing: true, maxFan: 5 } });
        expect(view().rules).toMatchObject({ requireTing: true, maxFan: 5, handsPerMatch: 1 });
        session.dispose();
    });
});

describe('GameSession bots', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('plays a bot’s turns and claims on its own', () => {
        const { session, view, discardDrawn } = startSession({ discardSeconds: null, claimSeconds: null }, [1, 2, 3]);
        discardDrawn();
        const myTurn = () => view().phase === 'turn' && view().activeSeat === 0;
        for (let i = 0; i < 200 && !myTurn(); i++) {
            // Claims wait for the human forever here, so pass on them.
            if (view().legalActions.length > 0) session.act('u0', view().version, { type: 'pass' });
            vi.advanceTimersByTime(100);
        }
        expect(myTurn()).toBe(true);
        expect(view().seats.map((seat) => seat.isBot)).toEqual([false, true, true, true]);
        expect(session.state.round.players.filter((player) => player.hasActed).length).toBeGreaterThan(1);
        session.dispose();
    });

    it('gives a player a moment to come back before the bot takes over, and gives the seat back', () => {
        const { session, view } = startSession({ discardSeconds: null });
        session.setAway('u0', true);
        expect(view().seats[0].connected).toBe(false);
        vi.advanceTimersByTime(TIMING.disconnectedMs - 100);
        expect(session.state.round.players[0].discards).toHaveLength(0);

        session.resync('u0');
        expect(view().seats[0].connected).toBe(true);
        vi.advanceTimersByTime(10 * MINUTES);
        expect(session.state.round.players[0].discards).toHaveLength(0);
        session.dispose();
    });

    it('plays on right away for a player who left, until they rejoin', () => {
        const { session, view } = startSession({ discardSeconds: null });
        session.leave('u0');
        expect(() => session.resync('u0')).toThrow('You left this game');
        vi.advanceTimersByTime(TIMING.botTurnMs + 10);
        expect(session.state.round.players[0].discards).toHaveLength(1);

        session.rejoin('u0');
        session.resync('u0');
        expect(view().seats[0].connected).toBe(true);
        session.dispose();
    });

    it('throws the drawn tile on its own after kou pai, even with no time limit', () => {
        const { session, view, discardDrawn } = startSession({ discardSeconds: null, claimSeconds: null }, [1, 2, 3]);
        // As if seat 0 had just declared kou pai: its hand is locked from now on.
        session.state.round.players[0].ting = true;
        discardDrawn();
        const myTurn = () => view().phase === 'turn' && view().activeSeat === 0;
        for (let i = 0; i < 400 && !myTurn(); i++) vi.advanceTimersByTime(50);
        expect(myTurn()).toBe(true);
        expect(view().legalActions).toEqual([{ type: 'discard', tileIds: [view().myDrawnTile] }]);
        expect(view().deadline).toBe(Date.now() + TIMING.autoDiscardMs);

        // The first discard may have been claimed, so look at what gets added.
        const drawn = view().myDrawnTile;
        const discards = () => session.state.round.players[0].discards;
        const before = discards().length;
        vi.advanceTimersByTime(TIMING.autoDiscardMs - 100);
        expect(discards()).toHaveLength(before);
        vi.advanceTimersByTime(200);
        expect(discards()).toHaveLength(before + 1);
        expect(discards().at(-1)).toBe(drawn);
        session.dispose();
    });

    it('drops the game when only bots are left for too long', () => {
        const { session } = startSession({ discardSeconds: null, handsPerMatch: 32 }, [1, 2, 3]);
        session.setAway('u0', true);
        vi.advanceTimersByTime(TIMING.abandonMs + 10);
        expect(session.isFinished).toBe(true);
    });
});
