import { InMemorySessionRepository } from '@app/persistence/in-memory/in-memory-session.repository.js';
import { InMemoryUserRepository } from '@app/persistence/in-memory/in-memory-user.repository.js';
import { AuthService } from './auth.service.js';

describe('SEED_USERS', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    const seed = async () => {
        const users = new InMemoryUserRepository();
        await new AuthService(users, new InMemorySessionRepository()).onModuleInit();
        return users.findByUsername('test1');
    };

    it('creates test accounts in memory', async () => {
        vi.stubEnv('SEED_USERS', 'true');
        vi.stubEnv('MONGODB_URI', '');
        expect(await seed()).not.toBeNull();
    });

    it('never puts them in a database', async () => {
        vi.stubEnv('SEED_USERS', 'true');
        vi.stubEnv('MONGODB_URI', 'mongodb://example');
        expect(await seed()).toBeNull();
    });
});
