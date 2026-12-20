/** The game server's address without a trailing slash. Empty when it's the same as the page's. */
export const SERVER_ORIGIN = SERVER_URL.replace(/\/+$/, '');

/** Base address for REST calls. In development, `proxy.conf.json` forwards it to the NestJS server. */
export const API_BASE = `${SERVER_ORIGIN}/api`;
