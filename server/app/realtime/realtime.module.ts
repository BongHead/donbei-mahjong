import { Global, Module } from '@nestjs/common';
import { AppEvents } from './app-events.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { RealtimeService } from './realtime.service.js';

@Global()
@Module({
    providers: [AppEvents, RealtimeService, RealtimeGateway],
    exports: [AppEvents, RealtimeService],
})
export class RealtimeModule {}
