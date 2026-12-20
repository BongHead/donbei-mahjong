import { Logger } from '@nestjs/common';
import { inBackground } from './background.js';

describe('inBackground', () => {
    it('logs a failure instead of letting it stop the server', async () => {
        const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
        const unhandled = vi.fn();
        process.once('unhandledRejection', unhandled);
        inBackground('save game 1', Promise.reject(new Error('no database')));
        await new Promise((resolve) => setTimeout(resolve, 10));
        process.off('unhandledRejection', unhandled);
        expect(unhandled).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith('Could not save game 1: no database');
        log.mockRestore();
    });
});
