import { Injectable, signal, type Signal } from '@angular/core';

/**
 * A small touch screen, upright or sideways. The same condition is written out in every phone-only `@media` rule.
 * It needs a touch screen, so a desktop browser never matches, however narrow its window is.
 */
export const PHONE_QUERY = '(pointer: coarse) and (max-width: 48rem), (pointer: coarse) and (max-height: 32rem)';

/** What kind of screen the page is on. Desktop is the default: only phones and touch screens change anything. */
@Injectable({ providedIn: 'root' })
export class DeviceService {
    /** Use the phone layout. */
    readonly isPhone = matches(PHONE_QUERY);
    /** Fingers rather than a mouse (also true on tablets): tap to choose a tile, tap again to discard it. */
    readonly isTouch = matches('(pointer: coarse)');
}

/** Follows a media query for as long as the app runs. */
function matches(query: string): Signal<boolean> {
    if (typeof matchMedia !== 'function') return signal(false);
    const list = matchMedia(query);
    const result = signal(list.matches);
    list.addEventListener('change', (event) => result.set(event.matches));
    return result;
}
