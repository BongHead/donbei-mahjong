import { clientOrigins } from './client-origins.js';

describe('clientOrigins', () => {
    it('defaults to the Angular dev server', () => {
        expect(clientOrigins('')).toEqual(['http://localhost:4200']);
    });

    it('accepts several addresses and drops paths', () => {
        expect(clientOrigins('https://me.github.io/game/, http://localhost:4200')).toEqual(['https://me.github.io', 'http://localhost:4200']);
    });

    it('explains what is wrong with an incomplete address', () => {
        expect(() => clientOrigins('me.github.io')).toThrow('CLIENT_ORIGIN must hold full addresses');
    });
});
