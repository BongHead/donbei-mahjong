import type { AuthResponse } from '@common/dto/auth.dto.js';
import type { UserProfile } from '@common/social/user.js';
import type { User } from '@app/persistence/models.js';
import { toProfile } from '@app/users/user-mapper.js';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { GuestCleanupService } from './guest-cleanup.service.js';
import { CurrentUser, HttpAuthGuard, type AuthenticatedRequest } from './http-auth.guard.js';

@Controller('auth')
export class AuthController {
    constructor(
        private readonly auth: AuthService,
        private readonly guests: GuestCleanupService,
    ) {}

    @Post('register')
    async register(@Body() body: unknown): Promise<AuthResponse> {
        return this.auth.register(body);
    }

    /** "Play as guest". */
    @Post('guest')
    async guest(@Body() body: unknown): Promise<AuthResponse> {
        return this.auth.guest(body);
    }

    /** A guest picks a username and password to keep their account. */
    @Post('upgrade')
    @HttpCode(HttpStatus.OK)
    @UseGuards(HttpAuthGuard)
    async upgrade(@Req() request: AuthenticatedRequest, @Body() body: unknown): Promise<AuthResponse> {
        return this.auth.upgrade(request.user, request.token, body);
    }

    @Post('login')
    @HttpCode(HttpStatus.OK)
    async login(@Body() body: unknown): Promise<AuthResponse> {
        return this.auth.login(body);
    }

    /** Also deletes a guest's account: without a password, they could never use it again. */
    @Post('logout')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(HttpAuthGuard)
    async logout(@Req() request: AuthenticatedRequest): Promise<void> {
        await this.auth.logout(request.token);
        if (request.user.isGuest) await this.guests.delete(request.user.id);
    }

    @Get('me')
    @UseGuards(HttpAuthGuard)
    me(@CurrentUser() user: User): UserProfile {
        return toProfile(user);
    }
}
