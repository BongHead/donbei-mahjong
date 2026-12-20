import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DEFAULT_LOBBY_SETTINGS, type LobbySettings } from '@common/lobby/lobby-settings';
import { I18nService } from '@app/core/i18n/i18n.service';
import { LobbySettingsFormComponent } from './lobby-settings-form.component';
import { describeSettings, sameSettings } from './settings-summary';

@Component({
    imports: [LobbySettingsFormComponent],
    template: `<app-lobby-settings-form [(settings)]="settings" [disabled]="disabled()" [rulesOpen]="true" />`,
})
class HostComponent {
    readonly settings = signal<LobbySettings>(structuredClone(DEFAULT_LOBBY_SETTINGS));
    readonly disabled = signal(false);
}

describe('LobbySettingsFormComponent', () => {
    beforeEach(() => localStorage.clear());

    const render = async () => {
        const fixture = TestBed.createComponent(HostComponent);
        await fixture.whenStable();
        const element = fixture.nativeElement as HTMLElement;
        const select = (name: string) => element.querySelector(`select[name="${name}"]`) as HTMLSelectElement;
        const choose = async (name: string, label: string) => {
            const control = select(name);
            const option = [...control.options].find((candidate) => candidate.textContent?.trim() === label);
            if (!option) throw new Error(`No option "${label}" in ${name}`);
            control.value = option.value;
            control.dispatchEvent(new Event('change'));
            await fixture.whenStable();
        };
        return { fixture, element, select, choose, host: fixture.componentInstance };
    };

    it('offers “No limit” for the turn and claim timers', async () => {
        const { select } = await render();
        const labels = (name: string) => [...select(name).options].map((option) => option.textContent?.trim());
        expect(labels('discardSeconds')).toContain('No limit');
        expect(labels('claimSeconds')).toContain('No limit');
        expect(labels('maxFan')).toContain('No cap');
    });

    it('updates the settings when the player picks options', async () => {
        const { choose, element, host, fixture } = await render();
        await choose('discardSeconds', 'No limit');
        await choose('discardPayment', 'All three pay');
        await choose('maxFan', '6 fan');
        await choose('startingPoints', '5,000');
        const robKong = element.querySelector('input[data-rule="allowRobKong"]') as HTMLInputElement;
        robKong.click();
        await fixture.whenStable();

        expect(host.settings().discardSeconds).toBeNull();
        expect(host.settings().startingPoints).toBe(5000);
        expect(host.settings().rules).toMatchObject({ discardPayment: 'allPay', maxFan: 6, allowRobKong: false });
        expect(host.settings().handsPerMatch).toBe(DEFAULT_LOBBY_SETTINGS.handsPerMatch);
    });

    it('resets to the defaults', async () => {
        const { host, element, fixture } = await render();
        host.settings.set({ ...DEFAULT_LOBBY_SETTINGS, handsPerMatch: 1, rules: { ...DEFAULT_LOBBY_SETTINGS.rules, requireTing: true } });
        await fixture.whenStable();
        (element.querySelector('button.reset') as HTMLButtonElement).click();
        await fixture.whenStable();
        expect(sameSettings(host.settings(), DEFAULT_LOBBY_SETTINGS)).toBe(true);
    });

    it('is read-only when disabled', async () => {
        const { host, element, fixture } = await render();
        host.disabled.set(true);
        await fixture.whenStable();
        expect((element.querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
        expect(element.querySelector('button.reset')).toBeNull();
    });
});

describe('settings summary', () => {
    it('describes the match length and turn time', () => {
        const i18n = TestBed.inject(I18nService);
        expect(describeSettings(DEFAULT_LOBBY_SETTINGS, i18n)).toBe('8 hands · 20s per turn · 1,000 points');
        expect(describeSettings({ ...DEFAULT_LOBBY_SETTINGS, handsPerMatch: 4, discardSeconds: null }, i18n)).toBe(
            '4 hands · no time limit · 1,000 points',
        );
    });

    it('compares settings regardless of key order', () => {
        const reordered = JSON.parse(
            JSON.stringify({ rules: DEFAULT_LOBBY_SETTINGS.rules, claimSeconds: 8, discardSeconds: 20, startingPoints: 1000, handsPerMatch: 8 }),
        );
        expect(sameSettings(reordered, DEFAULT_LOBBY_SETTINGS)).toBe(true);
        expect(sameSettings({ ...DEFAULT_LOBBY_SETTINGS, claimSeconds: null }, DEFAULT_LOBBY_SETTINGS)).toBe(false);
    });
});
