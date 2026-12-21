import { TestBed } from '@angular/core/testing';
import type { PlayerView } from '@common/game/player-view';
import type { HandResult } from '@common/game/scoring';
import { DEFAULT_RULE_CONFIG } from '@common/game/rule-config';
import type { LobbyDetail } from '@common/lobby/lobby';
import { DEFAULT_LOBBY_SETTINGS } from '@common/lobby/lobby-settings';
import { ResultDialogComponent } from './result-dialog.component';

const SCORES = [128, -64, 0, -64];

/** The match-over screen of a 1-hand match where everyone brought 100 points. */
const matchOver = {
    gameId: 'g',
    phase: 'matchOver',
    mySeat: 1,
    seats: SCORES.map((score, seat) => ({ displayName: `P${seat}`, score, points: 100 + score })),
    history: [],
    lastResult: null,
    readyForNext: [false, false, false, false],
    matchSummary: {
        gameId: 'g',
        endedAt: '2026-12-19T00:00:00Z',
        handsPlayed: 1,
        players: [0, 2, 1, 3].map((seat, index) => ({
            seat,
            userId: `u${seat}`,
            displayName: `P${seat}`,
            score: SCORES[seat],
            points: 100 + SCORES[seat],
            rank: Math.min(index + 1, 3),
        })),
    },
    rules: DEFAULT_RULE_CONFIG,
} as unknown as PlayerView;

describe('ResultDialogComponent', () => {
    const render = async (inputs: Record<string, unknown>) => {
        const fixture = TestBed.createComponent(ResultDialogComponent);
        fixture.componentRef.setInput('view', matchOver);
        for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
        await fixture.whenStable();
        const element = fixture.nativeElement as HTMLElement;
        const button = (label: string) => [...element.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
        return { fixture, element, button };
    };
    const lobby = { gameId: null, settings: DEFAULT_LOBBY_SETTINGS } as LobbyDetail;

    it('shows what each player won or lost and what they have left', async () => {
        const { element } = await render({});
        const rows = [...element.querySelectorAll('.standings li')].map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
        expect(rows[0]).toContain('+128');
        expect(rows[0]).toContain('228 points');
        expect(rows[2]).toContain('-64');
        expect(rows[2]).toContain('36 points');
    });

    it('says who ran out of points and that the next match starts over', async () => {
        const { element, fixture } = await render({ lobby });
        expect(element.querySelector('.out')).toBeNull();
        const summary = matchOver.matchSummary!;
        const players = summary.players.map((player) => (player.seat === 3 ? { ...player, points: 0 } : player));
        fixture.componentRef.setInput('view', { ...matchOver, matchSummary: { ...summary, players } });
        await fixture.whenStable();
        const text = element.querySelector('.out')?.textContent?.replace(/\s+/g, ' ').trim();
        expect(text).toBe('Out of points: P3. Everyone starts the next match with 1,000 points.');
    });

    it('lets a player ready up for another match without leaving the table', async () => {
        const { fixture, button } = await render({ lobby });
        const ready: boolean[] = [];
        fixture.componentInstance.readyAgain.subscribe((value) => ready.push(value));
        button('Play again')?.click();
        expect(ready).toEqual([true]);
        expect(button('Start the next match')).toBeUndefined();
    });

    it('lets the host start once everyone is ready', async () => {
        const { fixture, button } = await render({ lobby, isHost: true, canStart: false });
        let started = 0;
        fixture.componentInstance.startAgain.subscribe(() => started++);
        expect(button('Start the next match')?.disabled).toBe(true);
        fixture.componentRef.setInput('canStart', true);
        await fixture.whenStable();
        button('Start the next match')?.click();
        expect(started).toBe(1);
    });

    it('shows every player’s hand after a win or a draw', async () => {
        const tile = (id: number) => ({ id, kind: Math.floor(id / 4) });
        const hand = (first: number, melds: HandResult['revealedHands'][number]['melds'] = []) => ({
            concealed: [first, first + 4, first + 8].map(tile),
            melds,
        });
        const win = {
            handNumber: 1,
            dealer: 0,
            outcome: 'win',
            wins: [{ winner: 2, discarder: 0, selfDraw: false, robKong: false, winningTile: tile(100), fan: [], totalFan: 0, payments: [] }],
            scoreChanges: [0, 0, 0, 0],
            revealedHands: [hand(0), hand(1, [{ type: 'anGang', tiles: [tile(120), tile(121), tile(122), tile(123)] }]), hand(2), hand(3)],
        } as unknown as HandResult;
        const handOver = { ...matchOver, phase: 'handOver', matchSummary: null, lastResult: win } as unknown as PlayerView;
        const { element, fixture } = await render({ view: handOver });
        const others = [...element.querySelectorAll('.other')];
        // Turn order after the winner (seat 2): seats 3, 0, 1.
        expect(others.map((other) => other.getAttribute('data-seat'))).toEqual(['3', '0', '1']);
        expect(others.map((other) => other.querySelectorAll('.hand > app-tile').length)).toEqual([3, 3, 3]);
        // Seat 1's an gang is shown face up, like every meld at the end of a hand.
        expect(others[2].querySelectorAll('app-meld-group app-tile:not(.back)')).toHaveLength(4);
        expect(others[2].classList).toContain('me'); // mySeat is 1

        // A draw: all four, in turn order from the dealer (seat 0).
        fixture.componentRef.setInput('view', { ...handOver, lastResult: { ...win, outcome: 'draw', wins: [] } });
        await fixture.whenStable();
        expect([...element.querySelectorAll('.other')].map((other) => other.getAttribute('data-seat'))).toEqual(['0', '1', '2', '3']);
        expect(element.querySelector('.others h4')?.textContent?.trim()).toBe('Everyone’s hand');
    });

    it('only offers the way back when the lobby is gone', async () => {
        const { button } = await render({ lobby: null });
        expect(button('Back to the lobby')).toBeDefined();
        expect(button('Play again')).toBeUndefined();
    });
});
