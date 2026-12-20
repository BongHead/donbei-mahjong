import { Global, Module, type FactoryProvider, type Type } from '@nestjs/common';
import type { Db } from 'mongodb';
import { InMemoryFriendRepository } from './in-memory/in-memory-friend.repository.js';
import { InMemoryMatchRepository } from './in-memory/in-memory-match.repository.js';
import { InMemorySessionRepository } from './in-memory/in-memory-session.repository.js';
import { InMemoryUserRepository } from './in-memory/in-memory-user.repository.js';
import { MONGO_CONNECTION, MongoConnection, mongoUri } from './mongo/mongo-connection.js';
import { MongoFriendRepository } from './mongo/mongo-friend.repository.js';
import { MongoMatchRepository } from './mongo/mongo-match.repository.js';
import { MongoSessionRepository } from './mongo/mongo-session.repository.js';
import { MongoUserRepository } from './mongo/mongo-user.repository.js';
import { FRIEND_REPOSITORY, MATCH_REPOSITORY, SESSION_REPOSITORY, USER_REPOSITORY } from './repositories.js';

function repository(token: symbol, InMemory: Type<object>, Mongo: new (db: Db) => object): FactoryProvider<object> {
    return {
        provide: token,
        inject: [MONGO_CONNECTION],
        useFactory: (connection: MongoConnection | null) => (connection ? new Mongo(connection.db) : new InMemory()),
    };
}

/**
 * Where accounts, sessions, friends and matches are stored: MongoDB when `MONGODB_URI` is set, otherwise in memory
 * (lost when the server restarts). Lobbies and running games are always in memory.
 */
@Global()
@Module({
    providers: [
        {
            provide: MONGO_CONNECTION,
            useFactory: async (): Promise<MongoConnection | null> => {
                const uri = mongoUri();
                return uri ? MongoConnection.open(uri) : null;
            },
        },
        repository(USER_REPOSITORY, InMemoryUserRepository, MongoUserRepository),
        repository(SESSION_REPOSITORY, InMemorySessionRepository, MongoSessionRepository),
        repository(FRIEND_REPOSITORY, InMemoryFriendRepository, MongoFriendRepository),
        repository(MATCH_REPOSITORY, InMemoryMatchRepository, MongoMatchRepository),
    ],
    exports: [USER_REPOSITORY, SESSION_REPOSITORY, FRIEND_REPOSITORY, MATCH_REPOSITORY],
})
export class PersistenceModule {}
