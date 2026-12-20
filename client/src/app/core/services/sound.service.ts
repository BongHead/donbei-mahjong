import { Injectable, signal } from '@angular/core';

export type SoundName = 'discard' | 'draw' | 'claim' | 'win' | 'turn' | 'error';

const NOTES: Record<SoundName, [frequency: number, durationMs: number, type: OscillatorType][]> = {
    discard: [[220, 70, 'triangle']],
    draw: [[440, 40, 'sine']],
    claim: [
        [523, 90, 'square'],
        [659, 120, 'square'],
    ],
    win: [
        [523, 120, 'triangle'],
        [659, 120, 'triangle'],
        [784, 240, 'triangle'],
    ],
    turn: [[880, 60, 'sine']],
    error: [[150, 150, 'sawtooth']],
};

const MUTED_KEY = 'mahjong.muted';

/** Small synthesized sound effects (no audio files needed). */
@Injectable({ providedIn: 'root' })
export class SoundService {
    private context: AudioContext | null = null;
    readonly muted = signal(localStorage.getItem(MUTED_KEY) === 'true');

    toggleMuted(): void {
        this.muted.update((muted) => !muted);
        localStorage.setItem(MUTED_KEY, String(this.muted()));
    }

    play(name: SoundName): void {
        if (this.muted() || typeof AudioContext === 'undefined') return;
        try {
            this.context ??= new AudioContext();
            let start = this.context.currentTime;
            for (const [frequency, durationMs, type] of NOTES[name]) {
                const oscillator = this.context.createOscillator();
                const gain = this.context.createGain();
                oscillator.type = type;
                oscillator.frequency.value = frequency;
                gain.gain.setValueAtTime(0.08, start);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + durationMs / 1000);
                oscillator.connect(gain).connect(this.context.destination);
                oscillator.start(start);
                oscillator.stop(start + durationMs / 1000);
                start += durationMs / 1000;
            }
        } catch {
            // Audio is optional.
        }
    }
}
