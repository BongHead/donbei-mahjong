import { Injectable, signal } from '@angular/core';

export interface ToastAction {
    label: string;
    run: () => void;
}

export interface Toast {
    id: number;
    message: string;
    kind: 'info' | 'error' | 'success';
    action?: ToastAction;
}

const TOAST_MS = 5000;
const ACTION_TOAST_MS = 15_000;

/** Short messages in the corner of the screen. */
@Injectable({ providedIn: 'root' })
export class NotificationService {
    private nextId = 1;
    readonly toasts = signal<Toast[]>([]);

    show(message: string, kind: Toast['kind'] = 'info', action?: ToastAction): void {
        const toast: Toast = { id: this.nextId++, message, kind, action };
        this.toasts.update((toasts) => [...toasts.slice(-3), toast]);
        setTimeout(() => this.dismiss(toast.id), action ? ACTION_TOAST_MS : TOAST_MS);
    }

    error(message: string): void {
        this.show(message, 'error');
    }

    dismiss(id: number): void {
        this.toasts.update((toasts) => toasts.filter((toast) => toast.id !== id));
    }
}
