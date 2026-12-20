import type { CurrentGameResponse } from '@common/dto/api.dto.js';
import { CurrentUser, HttpAuthGuard } from '@app/auth/http-auth.guard.js';
import type { User } from '@app/persistence/models.js';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { GameManager } from './game-manager.service.js';

@Controller('games')
@UseGuards(HttpAuthGuard)
export class GamesController {
    constructor(private readonly games: GameManager) {}

    /** The game the signed-in user is playing, so the client can send them back to the table after a reload. */
    @Get('current')
    current(@CurrentUser() user: User): CurrentGameResponse {
        return { gameId: this.games.gameIdFor(user.id) };
    }
}
