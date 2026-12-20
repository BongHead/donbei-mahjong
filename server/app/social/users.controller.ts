import type { MatchHistoryEntry } from '@common/dto/api.dto.js';
import type { PublicUser, UserProfile } from '@common/social/user.js';
import { CurrentUser, HttpAuthGuard } from '@app/auth/http-auth.guard.js';
import type { User } from '@app/persistence/models.js';
import { MATCH_REPOSITORY, USER_REPOSITORY, type MatchRepository, type UserRepository } from '@app/persistence/repositories.js';
import { toProfile, toPublicUser } from '@app/users/user-mapper.js';
import { Controller, Get, Inject, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';

const SEARCH_LIMIT = 10;
const HISTORY_LIMIT = 20;

@Controller('users')
@UseGuards(HttpAuthGuard)
export class UsersController {
    constructor(
        @Inject(USER_REPOSITORY) private readonly users: UserRepository,
        @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
    ) {}

    /** Find players to add as friends. */
    @Get('search')
    async search(@CurrentUser() user: User, @Query('q') query: string | undefined): Promise<PublicUser[]> {
        const text = (query ?? '').trim();
        if (!text) return [];
        return (await this.users.search(text, SEARCH_LIMIT * 5))
            .filter((found) => found.id !== user.id && !found.isGuest)
            .slice(0, SEARCH_LIMIT)
            .map(toPublicUser);
    }

    @Get(':id')
    async profile(@Param('id') id: string): Promise<UserProfile> {
        const user = await this.users.findById(id);
        if (!user) throw new NotFoundException('No such player');
        return toProfile(user);
    }

    /** Recent finished matches, most recent first. */
    @Get(':id/matches')
    async history(@Param('id') id: string): Promise<MatchHistoryEntry[]> {
        const matches = await this.matches.listForUser(id, HISTORY_LIMIT);
        return matches.map((match) => ({
            gameId: match.id,
            endedAt: match.endedAt,
            handsPlayed: match.hands.length,
            players: match.players,
            hands: match.hands,
        }));
    }
}
