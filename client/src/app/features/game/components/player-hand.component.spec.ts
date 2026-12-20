import { TestBed } from '@angular/core/testing';
import { PlayerHandComponent } from './player-hand.component';

const HAND = [0, 4, 8].map((id) => ({ id, kind: id / 4 }));

describe('PlayerHandComponent', () => {
    const render = async (touch: boolean) => {
        const fixture = TestBed.createComponent(PlayerHandComponent);
        fixture.componentRef.setInput('hand', HAND);
        fixture.componentRef.setInput('order', [0, 4, 8]);
        fixture.componentRef.setInput('playable', new Set([0, 4]));
        fixture.componentRef.setInput('touch', touch);
        await fixture.whenStable();
        const discarded: number[] = [];
        fixture.componentInstance.discard.subscribe((id) => discarded.push(id));
        const slot = (id: number) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-tile-id="${id}"]`)!;
        const tap = async (id: number, event = 'click') => {
            slot(id).dispatchEvent(new MouseEvent(event, { bubbles: true }));
            await fixture.whenStable();
        };
        return { fixture, discarded, slot, tap };
    };

    it('discards on a double-click with a mouse, and ignores single clicks', async () => {
        const { discarded, slot, tap } = await render(false);
        await tap(0);
        await tap(0);
        expect(discarded).toEqual([]);
        expect(slot(0).classList).not.toContain('chosen');
        await tap(0, 'dblclick');
        expect(discarded).toEqual([0]);
    });

    it('chooses a tile with one tap and discards it with a second on touch screens', async () => {
        const { discarded, slot, tap } = await render(true);
        await tap(0);
        expect(slot(0).classList).toContain('chosen');
        await tap(4);
        expect(slot(0).classList).not.toContain('chosen');
        expect(discarded).toEqual([]);
        await tap(4);
        expect(discarded).toEqual([4]);
        // Browsers also report the two taps as a double-click.
        await tap(4, 'dblclick');
        expect(discarded).toEqual([4]);
    });

    it('ignores tiles that can’t be discarded, also when that changes after the first tap', async () => {
        const { fixture, discarded, slot, tap } = await render(true);
        await tap(8);
        expect(slot(8).classList).not.toContain('chosen');
        await tap(0);
        fixture.componentRef.setInput('playable', new Set());
        await fixture.whenStable();
        await tap(0);
        expect(discarded).toEqual([]);
    });
});
