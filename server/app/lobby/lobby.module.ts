import { GameModule } from '@app/game/game.module.js';
import { Module } from '@nestjs/common';
import { LobbyController } from './lobby.controller.js';
import { LobbyGateway } from './lobby.gateway.js';
import { LobbyService } from './lobby.service.js';

@Module({
    imports: [GameModule],
    controllers: [LobbyController],
    providers: [LobbyService, LobbyGateway],
    exports: [LobbyService],
})
export class LobbyModule {}
