import { AuthModule } from '@app/auth/auth.module.js';
import { GameModule } from '@app/game/game.module.js';
import { HealthController } from '@app/health/health.controller.js';
import { LobbyModule } from '@app/lobby/lobby.module.js';
import { PersistenceModule } from '@app/persistence/persistence.module.js';
import { RealtimeModule } from '@app/realtime/realtime.module.js';
import { SocialModule } from '@app/social/social.module.js';
import { Module } from '@nestjs/common';

@Module({
    imports: [PersistenceModule, AuthModule, RealtimeModule, GameModule, LobbyModule, SocialModule],
    controllers: [HealthController],
})
export class AppModule {}
