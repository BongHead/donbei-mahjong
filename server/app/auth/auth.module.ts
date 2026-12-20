import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { GuestCleanupService } from './guest-cleanup.service.js';
import { HttpAuthGuard } from './http-auth.guard.js';

@Global()
@Module({
    controllers: [AuthController],
    providers: [AuthService, GuestCleanupService, HttpAuthGuard],
    exports: [AuthService, HttpAuthGuard],
})
export class AuthModule {}
