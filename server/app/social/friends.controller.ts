import type { FriendRequestsResponse, FriendsResponse } from '@common/dto/api.dto.js';
import type { FriendRequest } from '@common/social/friends.js';
import { CurrentUser, HttpAuthGuard } from '@app/auth/http-auth.guard.js';
import type { User } from '@app/persistence/models.js';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { FriendsService } from './friends.service.js';

@Controller('friends')
@UseGuards(HttpAuthGuard)
export class FriendsController {
    constructor(private readonly friends: FriendsService) {}

    @Get()
    async list(@CurrentUser() user: User): Promise<FriendsResponse> {
        return { friends: await this.friends.list(user.id) };
    }

    @Get('requests')
    requests(@CurrentUser() user: User): Promise<FriendRequestsResponse> {
        return this.friends.requests(user.id);
    }

    @Post('requests')
    send(@CurrentUser() user: User, @Body() body: { username?: unknown }): Promise<FriendRequest> {
        return this.friends.sendRequest(user.id, body?.username);
    }

    @Post('requests/:id/accept')
    @HttpCode(HttpStatus.OK)
    accept(@CurrentUser() user: User, @Param('id') id: string): Promise<FriendRequest> {
        return this.friends.accept(user.id, id);
    }

    @Post('requests/:id/decline')
    @HttpCode(HttpStatus.OK)
    decline(@CurrentUser() user: User, @Param('id') id: string): Promise<FriendRequest> {
        return this.friends.decline(user.id, id);
    }

    @Delete(':userId')
    @HttpCode(HttpStatus.NO_CONTENT)
    async remove(@CurrentUser() user: User, @Param('userId') friendId: string): Promise<void> {
        await this.friends.remove(user.id, friendId);
    }
}
