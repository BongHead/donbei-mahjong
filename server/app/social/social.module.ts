import { GameModule } from '@app/game/game.module.js';
import { LobbyModule } from '@app/lobby/lobby.module.js';
import { Module } from '@nestjs/common';
import { FriendsController } from './friends.controller.js';
import { FriendsService } from './friends.service.js';
import { PresenceService } from './presence.service.js';
import { UsersController } from './users.controller.js';

@Module({
    imports: [GameModule, LobbyModule],
    controllers: [FriendsController, UsersController],
    providers: [FriendsService, PresenceService],
})
export class SocialModule {}
