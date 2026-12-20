import type { LobbyDetail, LobbyListEntry, LobbySummary } from '@common/lobby/lobby.js';
import { CurrentUser, HttpAuthGuard } from '@app/auth/http-auth.guard.js';
import type { User } from '@app/persistence/models.js';
import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { LobbyService } from './lobby.service.js';

@Controller('lobbies')
@UseGuards(HttpAuthGuard)
export class LobbyController {
    constructor(private readonly lobbies: LobbyService) {}

    /** The lobby browser: lobbies to go back to, public lobbies and lobbies hosted by friends. */
    @Get()
    list(@CurrentUser() user: User): Promise<LobbyListEntry[]> {
        return this.lobbies.listVisible(user.id);
    }

    /** The lobby the signed-in user is in, or null. */
    @Get('current')
    async current(@CurrentUser() user: User): Promise<{ lobby: LobbyDetail | null }> {
        return { lobby: await this.lobbies.currentFor(user.id) };
    }

    /** Preview a lobby by code before joining. */
    @Get(':code')
    byCode(@Param('code') code: string): Promise<LobbySummary> {
        return this.lobbies.findByCode(code);
    }
}
