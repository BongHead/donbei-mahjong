import { Injectable, Pipe, signal, type PipeTransform, inject } from '@angular/core';
import { EN, ZH, type TranslationKey } from './translations';

export type Language = 'en' | 'zh';
const LANGUAGE_KEY = 'mahjong.language';
const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = { en: EN, zh: ZH };

@Injectable({ providedIn: 'root' })
export class I18nService {
    readonly language = signal<Language>(localStorage.getItem(LANGUAGE_KEY) === 'zh' ? 'zh' : 'en');

    constructor() {
        document.documentElement.lang = this.language() === 'zh' ? 'zh-CN' : 'en';
    }

    toggle(): void {
        this.language.update((language) => (language === 'en' ? 'zh' : 'en'));
        localStorage.setItem(LANGUAGE_KEY, this.language());
        document.documentElement.lang = this.language() === 'zh' ? 'zh-CN' : 'en';
    }

    t(key: TranslationKey, params: Record<string, string | number> = {}): string {
        const template = DICTIONARIES[this.language()][key] ?? key;
        return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
    }
}

/** `{{ 'home.players' | t: { count: 3 } }}`. Impure so it updates when the language changes. */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
    private readonly i18n = inject(I18nService);

    transform(key: TranslationKey, params?: Record<string, string | number>): string {
        return this.i18n.t(key, params);
    }
}
