import { TestBed } from '@angular/core/testing';
import type { LegalAction } from '@common/game/actions';
import { ActionBarComponent } from './action-bar.component';

const LEGAL: LegalAction[] = [
    { type: 'ting', tileIds: [4] },
    { type: 'discard', tileIds: [0, 4] },
];

describe('ActionBarComponent', () => {
    const render = async (inputs: Record<string, unknown>) => {
        const fixture = TestBed.createComponent(ActionBarComponent);
        for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
        await fixture.whenStable();
        return { fixture, element: fixture.nativeElement as HTMLElement };
    };

    it('offers kou pai even when it is the only special move', async () => {
        const { fixture, element } = await render({ legal: LEGAL });
        const changes: boolean[] = [];
        fixture.componentInstance.tingModeChange.subscribe((value) => changes.push(value));
        const button = element.querySelector<HTMLButtonElement>('button.kou-pai');
        expect(button?.textContent).toContain('Kou pai');
        button?.click();
        expect(changes).toEqual([true]);
    });

    it('explains what locking the hand does, and can be cancelled', async () => {
        const { element } = await render({ legal: LEGAL, tingMode: true, earnsFan: true });
        expect(element.querySelector('.hint')?.textContent).toContain('1 more fan');
        expect(element.querySelector('button.kou-pai')?.textContent?.trim()).toBe('Cancel');
    });

    it('does not offer it otherwise', async () => {
        const { element } = await render({ legal: [{ type: 'discard', tileIds: [0] }] });
        expect(element.querySelector('button')).toBeNull();
    });
});
