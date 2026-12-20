import { TestBed } from '@angular/core/testing';
import type { GameEvent } from '@common/game/game-events';
import type { PlayerView } from '@common/game/player-view';
import type { HandResult } from '@common/game/scoring';
import { addToLog, type LogHand } from '../game-log';
import { TurnLogComponent } from './turn-log.component';

const tile = (id: number) => ({ id, kind: Math.floor(id / 4) });
const view = { mySeat: 0, seats: ['Me', 'Ann', 'Bo', 'Cy'].map((displayName) => ({ displayName })) } as unknown as PlayerView;
const build = (events: GameEvent[], hand = 1, log: LogHand[] = []) =>
    events.reduce((next, event) => addToLog(next, event, { number: hand, dealer: 0 }), log);

const FIRST_HAND: GameEvent[] = [
    { type: 'handStarted', handNumber: 1, dealer: 0 },
    { type: 'drew', seat: 0, fromBack: false },
    { type: 'discarded', seat: 0, tile: tile(0) },
    { type: 'claimed', seat: 2, meld: { type: 'peng', tiles: [tile(0), tile(1), tile(2)], claimedTileId: 0, fromSeat: 0 } },
    { type: 'discarded', seat: 2, tile: tile(40) },
    {
        type: 'won',
        result: {
            outcome: 'win',
            scoreChanges: [0, 16, -16, 0],
            wins: [{ winner: 1, discarder: 2, winningTile: tile(40) }],
        } as unknown as HandResult,
    },
];

describe('game log', () => {
    it('keeps moves newest first and marks claimed discards', () => {
        const [hand] = build(FIRST_HAND);
        expect(hand.moves.map((move) => move.type)).toEqual(['win', 'discard', 'meld', 'discard']);
        expect(hand.moves[3]).toMatchObject({ seat: 0, takenBy: 2 });
        expect(hand.moves[0]).toMatchObject({ seat: 1, from: 2, points: 16 });
        expect(hand.outcome).toBe('win');
        expect(new Set(hand.moves.map((move) => move.id)).size).toBe(4);
    });

    it('starts a new group for each hand', () => {
        const log = build([{ type: 'handStarted', handNumber: 2, dealer: 0 }], 2, build(FIRST_HAND));
        expect(log.map((hand) => [hand.number, hand.moves.length])).toEqual([
            [2, 0],
            [1, 4],
        ]);
    });
});

describe('TurnLogComponent', () => {
    const render = async (log: LogHand[]) => {
        const fixture = TestBed.createComponent(TurnLogComponent);
        fixture.componentRef.setInput('log', log);
        fixture.componentRef.setInput('view', view);
        await fixture.whenStable();
        const element = fixture.nativeElement as HTMLElement;
        const rows = () => [...element.querySelectorAll('.move')].map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
        const click = async (selector: string) => {
            element.querySelector<HTMLElement>(selector)?.click();
            await fixture.whenStable();
        };
        return { element, rows, click };
    };

    it('shows who did what, with the tiles', async () => {
        const { element, rows } = await render(build(FIRST_HAND));
        expect(rows()[0]).toContain('Ann');
        expect(rows()[0]).toContain('+16');
        expect(rows()[2]).toContain('from Me');
        expect(rows()[3]).toContain('taken by Bo');
        expect(element.querySelectorAll('.move.meld app-tile')).toHaveLength(3);
    });

    it('can hide plain discards', async () => {
        const { rows, click } = await render(build(FIRST_HAND));
        await click('.filter button:last-child');
        expect(rows()).toHaveLength(2);
    });

    it('folds finished hands into their result, and opens them on click', async () => {
        const { element, rows, click } = await render(build([{ type: 'handStarted', handNumber: 2, dealer: 0 }], 2, build(FIRST_HAND)));
        expect(rows()).toHaveLength(0);
        expect(element.querySelector('section:last-child .hand')?.textContent?.replace(/\s+/g, ' ')).toContain('Ann +16');
        await click('section:last-child .hand');
        expect(rows()).toHaveLength(4);
    });
});
