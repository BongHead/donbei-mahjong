import { Global, Module } from '@nestjs/common';
import { InMemoryFriendRepository } from './in-memory/in-memory-friend.repository.js';
import { InMemoryMatchRepository } from './in-memory/in-memory-match.repository.js';
import { InMemorySessionRepository } from './in-memory/in-memory-session.repository.js';
import { InMemoryUserRepository } from './in-memory/in-memory-user.repository.js';
import { FRIEND_REPOSITORY, MATCH_REPOSITORY, SESSION_REPOSITORY, USER_REPOSITORY } from './repositories.js';

/**
 * The "database" for now: every repository is an in-memory map, lost when the server restarts.
 * To use a real database, bind these tokens to database-backed classes instead.
 */
@Global()
@Module({
    providers: [
        { provide: USER_REPOSITORY, useClass: InMemoryUserRepository },
        { provide: SESSION_REPOSITORY, useClass: InMemorySessionRepository },
        { provide: FRIEND_REPOSITORY, useClass: InMemoryFriendRepository },
        { provide: MATCH_REPOSITORY, useClass: InMemoryMatchRepository },
    ],
    exports: [USER_REPOSITORY, SESSION_REPOSITORY, FRIEND_REPOSITORY, MATCH_REPOSITORY],
})
export class PersistenceModule {}
