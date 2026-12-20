import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { LegalAction, PlayerAction, SpecialSet } from '@common/game/actions';
import type { Tile, TileId } from '@common/tiles/tile';
import { TranslatePipe } from '@app/core/i18n/i18n.service';
import type { TranslationKey } from '@app/core/i18n/translations';
import { TileComponent } from '@app/shared/components/tile.component';

const kindOf = (id: TileId): number => Math.floor(id / 4);

interface ActionButton {
    key: string;
    label: TranslationKey;
    style: string;
    action: PlayerAction | LegalAction;
    tileKind?: number;
}

/**
 * Buttons for everything the server says the player may do right now, except discarding (that's done on the tiles).
 * Nothing here decides legality.
 */
@Component({
    selector: 'app-action-bar',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [TileComponent, TranslatePipe],
    template: `
        @if (chiChoices(); as choices) {
            <div class="bar chooser" role="group" [attr.aria-label]="'game.chooseChi' | t">
                <span class="label">{{ 'game.chooseChi' | t }}</span>
                @for (pair of choices; track $index) {
                    <button class="choice" [disabled]="disabled()" (click)="choose({ type: 'chi', tileIds: pair })">
                        @for (kind of chiKinds(pair); track $index) {
                            <app-tile [kind]="kind" size="sm" [highlight]="kind === claimable()?.kind" />
                        }
                    </button>
                }
                <button (click)="chiChoices.set(null)">{{ 'common.cancel' | t }}</button>
            </div>
        } @else if (buttons().length || tingAvailable()) {
            <div class="bar" role="group">
                @if (claimable() && hasPass()) {
                    <span class="label">{{ 'game.claimTime' | t }}</span>
                    <app-tile [kind]="claimable()!.kind" size="md" [highlight]="true" />
                }
                @for (button of buttons(); track button.key) {
                    <button [class]="button.style" [disabled]="disabled()" (click)="press(button.action)">
                        @if (button.tileKind !== undefined) {
                            <app-tile [kind]="button.tileKind" size="sm" />
                        }
                        {{ button.label | t }}
                    </button>
                }
                @if (tingAvailable()) {
                    <button class="kou-pai" [class.on]="tingMode()" [attr.aria-pressed]="tingMode()" (click)="tingModeChange.emit(!tingMode())">
                        {{ (tingMode() ? 'common.cancel' : 'game.action.ting') | t }}
                    </button>
                }
            </div>
        }
        @if (tingMode() && tingAvailable()) {
            <p class="hint" aria-live="polite">{{ (earnsFan() ? 'game.tingModeFan' : 'game.tingMode') | t }}</p>
        }
    `,
    styles: `
        :host {
            display: block;
            min-height: 3rem;
        }
        .bar {
            display: flex;
            gap: 0.5rem;
            align-items: center;
            justify-content: center;
            flex-wrap: wrap;
            animation: rise 180ms ease-out;
        }
        .label {
            color: var(--ivory);
            font-weight: 700;
        }
        button {
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
            font-size: 1rem;
            padding: 0.55rem 1rem;
        }
        button.win {
            background: #b3261e;
            border-color: #b3261e;
            color: white;
            font-size: 1.15rem;
            animation: pulse 1s ease-in-out infinite;
        }
        button.claim {
            background: var(--gold);
            border-color: #c99a1d;
        }
        .choice {
            gap: 1px;
            padding: 0.3rem;
        }
        button.kou-pai {
            background: #1f5fa8;
            border-color: #1f5fa8;
            color: white;
        }
        button.kou-pai.on {
            background: transparent;
            border-color: var(--ivory);
        }
        .hint {
            text-align: center;
            color: var(--ivory);
            margin: 0.3rem 0 0;
        }
        @media (pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem) {
            :host {
                min-height: 0;
            }
            .bar {
                gap: 0.4rem;
            }
            button {
                padding: 0.4rem 0.9rem;
            }
            .hint {
                margin: 0.2rem 0 0;
                font-size: 0.85rem;
            }
        }
        @keyframes rise {
            from {
                transform: translateY(0.4rem);
                opacity: 0;
            }
        }
        @keyframes pulse {
            50% {
                transform: scale(1.06);
            }
        }
    `,
})
export class ActionBarComponent {
    readonly legal = input.required<LegalAction[]>();
    readonly claimable = input<Tile | null>(null);
    readonly disabled = input(false);
    /** The player pressed "Kou pai" and is choosing which tile to throw as they lock their hand. */
    readonly tingMode = input(false);
    /** Kou pai adds a fan at this table. */
    readonly earnsFan = input(false);
    readonly act = output<PlayerAction>();
    readonly tingModeChange = output<boolean>();

    protected readonly chiChoices = signal<[TileId, TileId][] | null>(null);
    protected readonly hasPass = computed(() => this.legal().some((action) => action.type === 'pass'));
    protected readonly tingAvailable = computed(() => this.legal().some((action) => action.type === 'ting'));

    protected readonly buttons = computed(() => {
        const result: ActionButton[] = [];
        for (const action of this.legal()) {
            switch (action.type) {
                case 'hu':
                    result.push({ key: 'hu', label: 'game.action.hu', style: 'win', action: { type: 'hu' } });
                    break;
                case 'mingGang':
                case 'peng':
                    result.push({
                        key: action.type,
                        label: `game.action.${action.type}` as TranslationKey,
                        style: 'claim',
                        action: { type: action.type },
                    });
                    break;
                case 'chi':
                    result.push({ key: 'chi', label: 'game.action.chi', style: 'claim', action });
                    break;
                case 'anGang':
                    for (const kind of action.kinds) {
                        result.push({
                            key: `an${kind}`,
                            label: 'game.action.anGang',
                            style: 'claim',
                            action: { type: 'anGang', kind },
                            tileKind: kind,
                        });
                    }
                    break;
                case 'buGang':
                    for (const tileId of action.tileIds) {
                        result.push({
                            key: `bu${tileId}`,
                            label: 'game.action.buGang',
                            style: 'claim',
                            action: { type: 'buGang', tileId },
                            tileKind: kindOf(tileId),
                        });
                    }
                    break;
                case 'specialSet':
                    for (const set of action.sets) {
                        result.push({
                            key: set,
                            label: `game.action.${set}` as TranslationKey,
                            style: 'claim',
                            action: { type: 'specialSet', set: set as SpecialSet },
                        });
                    }
                    break;
                case 'pass':
                    result.push({ key: 'pass', label: 'game.action.pass', style: '', action: { type: 'pass' } });
                    break;
                default:
                    break;
            }
        }
        // Pass goes last.
        return result.sort((a, b) => Number(a.key === 'pass') - Number(b.key === 'pass'));
    });

    protected chiKinds(pair: [TileId, TileId]): number[] {
        const claimed = this.claimable()?.kind;
        return [...pair.map(kindOf), ...(claimed === undefined ? [] : [claimed])].sort((a, b) => a - b);
    }

    protected press(action: PlayerAction | LegalAction): void {
        if (action.type === 'chi' && 'options' in action) {
            if (action.options.length === 1) this.act.emit({ type: 'chi', tileIds: action.options[0] });
            else this.chiChoices.set(action.options);
            return;
        }
        this.act.emit(action as PlayerAction);
    }

    protected choose(action: PlayerAction): void {
        this.chiChoices.set(null);
        this.act.emit(action);
    }
}
