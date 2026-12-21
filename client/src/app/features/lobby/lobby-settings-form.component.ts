import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
    CLAIM_SECONDS_CHOICES,
    DEFAULT_LOBBY_SETTINGS,
    DISCARD_SECONDS_CHOICES,
    HANDS_PER_MATCH_CHOICES,
    MAX_FAN_CHOICES,
    SELF_DRAW_FAN_CHOICES,
    STARTING_POINTS_CHOICES,
    type HouseRules,
    type LobbySettings,
} from '@common/lobby/lobby-settings';
import { TranslatePipe } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';

type BooleanRule = {
    [K in keyof HouseRules]: HouseRules[K] extends boolean ? K : never;
}[keyof HouseRules];

const BOOLEAN_RULES: BooleanRule[] = [
    'allowRobKong',
    'kouPai',
    'requireTing',
    'anGangOpensDoor',
    'specialSetOpensDoor',
    'specialSetCountsAsTriplet',
    'singleWaitIncludesEdge',
    'dealerKeepsOnDraw',
];

/** Adds the current value to a list of choices if it isn't one of them (e.g. set through the API). */
function withCurrent<T>(choices: readonly T[], current: T): T[] {
    return choices.includes(current) ? [...choices] : [...choices, current];
}

/**
 * Lobby settings: starting points, match length, time limits and house rules. Used on the create-lobby card and in the lobby room
 * (read-only for everyone but the host). The server validates whatever is chosen.
 */
@Component({
    selector: 'app-lobby-settings-form',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DecimalPipe, FormsModule, TranslatePipe],
    template: `
        <fieldset [disabled]="disabled()">
            <div class="basics">
                <label>
                    {{ 'settings.handsPerMatch' | t }}
                    <select name="handsPerMatch" [ngModel]="settings().handsPerMatch" (ngModelChange)="set('handsPerMatch', $event)">
                        @for (hands of handsChoices(); track hands) {
                            <option [ngValue]="hands">{{ hands }}</option>
                        }
                    </select>
                </label>
                <label>
                    {{ 'settings.startingPoints' | t }}
                    <select name="startingPoints" [ngModel]="settings().startingPoints" (ngModelChange)="set('startingPoints', $event)">
                        @for (points of pointsChoices(); track points) {
                            <option [ngValue]="points">{{ points | number }}</option>
                        }
                    </select>
                </label>
                <label>
                    {{ 'settings.turnTime' | t }}
                    <select name="discardSeconds" [ngModel]="settings().discardSeconds" (ngModelChange)="set('discardSeconds', $event)">
                        @for (seconds of turnChoices(); track seconds) {
                            <option [ngValue]="seconds">
                                {{ seconds === null ? ('settings.noLimit' | t) : ('settings.seconds' | t: { n: seconds }) }}
                            </option>
                        }
                    </select>
                </label>
                <label>
                    {{ 'settings.claimTime' | t }}
                    <select name="claimSeconds" [ngModel]="settings().claimSeconds" (ngModelChange)="set('claimSeconds', $event)">
                        @for (seconds of claimChoices(); track seconds) {
                            <option [ngValue]="seconds">
                                {{ seconds === null ? ('settings.noLimit' | t) : ('settings.seconds' | t: { n: seconds }) }}
                            </option>
                        }
                    </select>
                </label>
            </div>

            <details [open]="rulesOpen()">
                <summary>{{ 'settings.houseRules' | t }}</summary>
                <div class="rules">
                    <label>
                        {{ 'settings.discardPayment' | t }}
                        <select name="discardPayment" [ngModel]="settings().rules.discardPayment" (ngModelChange)="setRule('discardPayment', $event)">
                            <option ngValue="discarderOnly">{{ 'settings.discardPayment.discarderOnly' | t }}</option>
                            <option ngValue="allPay">{{ 'settings.discardPayment.allPay' | t }}</option>
                            <option ngValue="discarderDouble">{{ 'settings.discardPayment.discarderDouble' | t }}</option>
                        </select>
                    </label>
                    <label>
                        {{ 'settings.multipleWinners' | t }}
                        <select
                            name="multipleWinners"
                            [ngModel]="settings().rules.multipleWinners"
                            (ngModelChange)="setRule('multipleWinners', $event)"
                        >
                            <option ngValue="closestOnly">{{ 'settings.multipleWinners.closestOnly' | t }}</option>
                            <option ngValue="all">{{ 'settings.multipleWinners.all' | t }}</option>
                        </select>
                    </label>
                    <label>
                        {{ 'settings.dealerAfterWin' | t }}
                        <select name="dealerAfterWin" [ngModel]="settings().rules.dealerAfterWin" (ngModelChange)="setRule('dealerAfterWin', $event)">
                            <option ngValue="rotate">{{ 'settings.dealerAfterWin.rotate' | t }}</option>
                            <option ngValue="winner">{{ 'settings.dealerAfterWin.winner' | t }}</option>
                        </select>
                    </label>
                    <label>
                        {{ 'settings.discardPile' | t }}
                        <select name="discardPile" [ngModel]="settings().rules.discardPile" (ngModelChange)="setRule('discardPile', $event)">
                            <option ngValue="rows">{{ 'settings.discardPile.rows' | t }}</option>
                            <option ngValue="heap">{{ 'settings.discardPile.heap' | t }}</option>
                        </select>
                    </label>
                    <div class="two">
                        <label>
                            {{ 'settings.maxFan' | t }}
                            <select name="maxFan" [ngModel]="settings().rules.maxFan" (ngModelChange)="setRule('maxFan', $event)">
                                @for (fan of maxFanChoices(); track fan) {
                                    <option [ngValue]="fan">{{ fan === null ? ('settings.noCap' | t) : ('settings.fan' | t: { n: fan }) }}</option>
                                }
                            </select>
                        </label>
                        <label>
                            {{ 'settings.selfDrawFan' | t }}
                            <select name="selfDrawFan" [ngModel]="settings().rules.selfDrawFan" (ngModelChange)="setRule('selfDrawFan', $event)">
                                @for (fan of selfDrawChoices(); track fan) {
                                    <option [ngValue]="fan">{{ 'settings.fan' | t: { n: fan } }}</option>
                                }
                            </select>
                        </label>
                    </div>
                    @for (rule of booleanRules; track rule) {
                        <label class="check">
                            <input
                                type="checkbox"
                                [name]="rule"
                                [attr.data-rule]="rule"
                                [ngModel]="settings().rules[rule]"
                                (ngModelChange)="setRule(rule, $event)"
                            />
                            {{ ruleLabel(rule) | t }}
                        </label>
                    }
                    @if (!disabled()) {
                        <button type="button" class="small reset" (click)="reset()">{{ 'settings.reset' | t }}</button>
                    }
                </div>
            </details>
        </fieldset>
    `,
    styles: `
        fieldset {
            border: 0;
            margin: 0;
            padding: 0;
            min-width: 0;
            display: grid;
            gap: 0.75rem;
        }
        .basics {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
            gap: 0.6rem;
        }
        details {
            border: 1px solid var(--line);
            border-radius: 0.5rem;
            padding: 0.5rem 0.75rem;
            background: rgba(255, 255, 255, 0.5);
        }
        summary {
            cursor: pointer;
            font-weight: 700;
        }
        .rules {
            display: grid;
            gap: 0.6rem;
            margin-top: 0.6rem;
        }
        .two {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 0.6rem;
        }
        .check {
            display: flex;
            gap: 0.5rem;
            align-items: flex-start;
            font-weight: 400;
        }
        .check input {
            margin-top: 0.15rem;
            flex: none;
        }
        .reset {
            justify-self: start;
        }
        select {
            width: 100%;
            min-width: 0;
        }
        fieldset:disabled select,
        fieldset:disabled input {
            opacity: 0.75;
        }
    `,
})
export class LobbySettingsFormComponent {
    readonly settings = model.required<LobbySettings>();
    readonly disabled = input(false);
    /** Show the house rules expanded. */
    readonly rulesOpen = input(false);

    protected readonly booleanRules = BOOLEAN_RULES;
    protected readonly handsChoices = computed(() => withCurrent(HANDS_PER_MATCH_CHOICES, this.settings().handsPerMatch));
    protected readonly pointsChoices = computed(() => withCurrent<number>(STARTING_POINTS_CHOICES, this.settings().startingPoints));
    protected readonly turnChoices = computed(() => withCurrent<number | null>(DISCARD_SECONDS_CHOICES, this.settings().discardSeconds));
    protected readonly claimChoices = computed(() => withCurrent<number | null>(CLAIM_SECONDS_CHOICES, this.settings().claimSeconds));
    protected readonly maxFanChoices = computed(() => withCurrent<number | null>(MAX_FAN_CHOICES, this.settings().rules.maxFan));
    protected readonly selfDrawChoices = computed(() => withCurrent<number>(SELF_DRAW_FAN_CHOICES, this.settings().rules.selfDrawFan));

    protected ruleLabel(rule: BooleanRule): TranslationKey {
        return `settings.${rule}` as TranslationKey;
    }

    protected set<K extends Exclude<keyof LobbySettings, 'rules'>>(key: K, value: LobbySettings[K]): void {
        this.settings.update((settings) => ({ ...settings, [key]: value }));
    }

    protected setRule<K extends keyof HouseRules>(key: K, value: HouseRules[K]): void {
        this.settings.update((settings) => ({ ...settings, rules: { ...settings.rules, [key]: value } }));
    }

    protected reset(): void {
        this.settings.set(structuredClone(DEFAULT_LOBBY_SETTINGS));
    }
}
