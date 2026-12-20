const DEFAULT_CLIENT_ORIGIN = 'http://localhost:4200';

/**
 * The web addresses the client may be served from: `CLIENT_ORIGIN`, separated by commas. Paths are dropped, because
 * browsers only send the origin (`https://user.github.io/game/` counts as `https://user.github.io`).
 */
export function clientOrigins(setting = process.env.CLIENT_ORIGIN): string[] {
    const addresses = (setting ?? '')
        .split(',')
        .map((address) => address.trim())
        .filter(Boolean);
    return (addresses.length ? addresses : [DEFAULT_CLIENT_ORIGIN]).map((address) => {
        if (!URL.canParse(address)) throw new Error(`CLIENT_ORIGIN must hold full addresses like https://example.com, got "${address}"`);
        return new URL(address).origin;
    });
}
