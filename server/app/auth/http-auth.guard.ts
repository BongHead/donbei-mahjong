import type { User } from '@app/persistence/models.js';
import { CanActivate, createParamDecorator, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';

export interface AuthenticatedRequest extends Request {
    user: User;
    token: string;
}

export function bearerToken(header: string | undefined): string | null {
    return header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : null;
}

/** Requires `Authorization: Bearer <token>` and puts the signed-in user on the request. */
@Injectable()
export class HttpAuthGuard implements CanActivate {
    constructor(private readonly auth: AuthService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
        const token = bearerToken(request.headers.authorization);
        const user = await this.auth.userForToken(token);
        if (!token || !user) throw new UnauthorizedException('Please sign in');
        request.user = user;
        request.token = token;
        return true;
    }
}

/** The signed-in user, in a route guarded by HttpAuthGuard. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): User => {
    return context.switchToHttp().getRequest<AuthenticatedRequest>().user;
});
