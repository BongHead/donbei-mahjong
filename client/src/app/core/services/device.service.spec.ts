import { PHONE_QUERY } from './device.service';

describe('PHONE_QUERY', () => {
    it('only ever matches touch screens, so the desktop layout stays as it is', () => {
        for (const condition of PHONE_QUERY.split(', ')) expect(condition).toContain('(pointer: coarse)');
    });
});
