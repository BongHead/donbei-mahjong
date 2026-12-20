import { TestBed } from '@angular/core/testing';
import { I18nService } from './i18n.service';
import { EN, ZH } from './translations';

describe('I18nService', () => {
    beforeEach(() => localStorage.clear());

    it('has every key in both languages', () => {
        expect(Object.keys(ZH).sort()).toEqual(Object.keys(EN).sort());
        expect(Object.values(ZH).every((text) => text.length > 0)).toBe(true);
    });

    it('fills in parameters and switches language', () => {
        const i18n = TestBed.inject(I18nService);
        expect(i18n.t('home.players', { count: 3 })).toBe('3/4 players');
        i18n.toggle();
        expect(i18n.t('home.players', { count: 3 })).toBe('3/4 名玩家');
        expect(localStorage.getItem('mahjong.language')).toBe('zh');
    });

    it('uses the same parameters in both languages', () => {
        const params = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
        for (const key of Object.keys(EN) as (keyof typeof EN)[]) expect(params(ZH[key]), key).toBe(params(EN[key]));
    });
});
