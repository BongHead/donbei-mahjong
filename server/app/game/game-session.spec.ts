import { DEFAULT_LOBBY_SETTINGS, type LobbySettings } from '@common/lobby/lobby-settings.js';
import type { GameViewMessage } from '@common/socket-events/payloads.js';
import { ruleConfigFor } from '@app/lobby/lobby-settings.js';
import { parseKinds } from './engine/notation.js';
import { seededRng } from './engine/rng.js';
import { FILLER } from './engine/testing/round-builder.js';
import { createRiggedWall } from './engine/wall.js';
import type { GameTiming } from './game-config.js';
import { GameSession, type GamePlayer } from './game-session.js';

const TIMING: GameTiming = { graceMs: 0, minClaimWindowMs: 100, disconnectedMs: 1000, handOverMs: 1000, abandonMs: 600_000 };
const PLAYERS: [GamePlayer, GamePlayer, GamePlayer, GamePlayer] = [0, 1, 2, 3].map((n) => ({
    userId: `u${n}`,
    displayName: `P${n}`,
    points: 1000,
})) as never;
const MINUTES = 60_000;

/** Seat 0 deals and holds 5z as its drawn tile; seat 2 holds a pair of 5z, so it can peng that discard. */
const riggedWall = () =>
    createRiggedWall(parseKinds(`${FILLER[0]} ${FILLER[1]} 3w 6w 9w 3t 6t 9t 3b 6b 9b 1w 1t 5z 5z ${FILLER[3]} 5z`), [], seededRng(1));

function startSession(settings: Partial<LobbySettings>) {
    const messages: GameViewMessage[] = [];
    const fullSettings = { ...DEFAULT_LOBBY_SETTINGS, handsPerMatch: 1, ...settings };
    const session = new GameSession({
        id: 'game',
        lobbyId: 'lobby',
        players: PLAYERS,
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
        session.setConnected('u0', false);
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

        session.setConnected('u2', false);
        vi.advanceTimersByTime(TIMING.disconnectedMs + 10);
        expect(view().phase).toBe('turn');
        expect(view().activeSeat).toBe(1);
        expect(session.state.round.players[2].melds).toEqual([]);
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
