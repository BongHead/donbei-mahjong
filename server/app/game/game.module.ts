import { Module } from '@nestjs/common';
import { DEFAULT_GAME_TIMING, defaultWallFactory, GAME_TIMING, WALL_FACTORY } from './game-config.js';
import { GameManager } from './game-manager.service.js';
import { GameGateway } from './game.gateway.js';
import { GamesController } from './games.controller.js';

@Module({
    controllers: [GamesController],
    providers: [
        GameManager,
        GameGateway,
        { provide: GAME_TIMING, useValue: DEFAULT_GAME_TIMING },
        { provide: WALL_FACTORY, useFactory: defaultWallFactory },
    ],
    exports: [GameManager],
})
export class GameModule {}
