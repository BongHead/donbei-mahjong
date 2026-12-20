import type { AuthResponse } from '@common/dto/auth.dto.js';
import { DISPLAY_NAME_MAX_LENGTH, GUEST_USERNAME_PREFIX, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, USERNAME_PATTERN } from '@common/dto/auth.dto.js';
import type { User } from '@app/persistence/models.js';
import { mongoUri } from '@app/persistence/mongo/mongo-connection.js';
import { SESSION_REPOSITORY, USER_REPOSITORY, type SessionRepository, type UserRepository } from '@app/persistence/repositories.js';
import { EMPTY_STATS, toPublicUser } from '@app/users/user-mapper.js';
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Inject,
    Injectable,
    Logger,
    UnauthorizedException,
    type OnModuleInit,
} from '@nestjs/common';
import { randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keyLength: number) => Promise<Buffer>;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const TOKEN_BYTES = 32;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Guests can't sign back in, so their session is their account: keep it for a day. */
export const GUEST_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const GUEST_ID_BYTES = 3;

interface Credentials {
    username: string;
    password: string;
    displayName?: string;
}

/** Development accounts created when SEED_USERS=true (password: password1). Never in a database. */
export const SEED_USERNAMES = ['test1', 'test2', 'test3', 'test4'];
const SEED_PASSWORD = 'password1';

@Injectable()
export class AuthService implements OnModuleInit {
    constructor(
        @Inject(USER_REPOSITORY) private readonly users: UserRepository,
        @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    ) {}

    async onModuleInit(): Promise<void> {
        if (process.env.SEED_USERS !== 'true') return;
        const logger = new Logger(AuthService.name);
        if (mongoUri()) {
            // Their password is public, and in a database they would stay for good.
            logger.warn('SEED_USERS is ignored when a database is used');
            return;
        }
        for (const username of SEED_USERNAMES) {
            if (!(await this.users.findByUsername(username)))
                await this.register({ username, password: SEED_PASSWORD, displayName: username.replace('test', 'Player ') });
        }
        logger.warn(`SEED_USERS: created ${SEED_USERNAMES.join(', ')} (password: ${SEED_PASSWORD})`);
    }

    async register(body: unknown): Promise<AuthResponse> {
        const { username, password, displayName } = this.parseCredentials(body, true);
        await this.assertUsernameFree(username);
        const user = await this.users.create({
            id: randomUUID(),
            username,
            displayName: displayName || username,
            ...(await this.hashPassword(password)),
            createdAt: new Date().toISOString(),
            stats: { ...EMPTY_STATS },
            isGuest: false,
        });
        return { token: await this.startSession(user), user: toPublicUser(user) };
    }

    /**
     * "Play as guest": a temporary account with a generated username and no usable password.
     * It can play right away; it can't add friends, and it's gone once its session ends (unless upgraded).
     */
    async guest(body: unknown): Promise<AuthResponse> {
        const requested = (body as Record<string, unknown> | null)?.['displayName'];
        const displayName = typeof requested === 'string' ? requested.trim() : '';
        if (displayName.length > DISPLAY_NAME_MAX_LENGTH)
            throw new BadRequestException(`Display names are at most ${DISPLAY_NAME_MAX_LENGTH} characters`);

        let username: string;
        do username = GUEST_USERNAME_PREFIX + randomBytes(GUEST_ID_BYTES).toString('hex');
        while (await this.users.findByUsername(username));

        const user = await this.users.create({
            id: randomUUID(),
            username,
            displayName: displayName || `Guest ${randomInt(1000, 10_000)}`,
            // A random secret nobody knows: guests can't sign in with a password.
            ...(await this.hashPassword(randomBytes(TOKEN_BYTES).toString('base64'))),
            createdAt: new Date().toISOString(),
            stats: { ...EMPTY_STATS },
            isGuest: true,
        });
        return { token: await this.startSession(user, GUEST_SESSION_TTL_MS), user: toPublicUser(user) };
    }

    /** Turns a guest into a regular account. Same id, so stats, lobby and current game carry over; the token stays valid. */
    async upgrade(user: User, token: string, body: unknown): Promise<AuthResponse> {
        if (!user.isGuest) throw new ForbiddenException('This account already has a password');
        const { username, password, displayName } = this.parseCredentials(body, true);
        await this.assertUsernameFree(username);
        const upgraded = await this.users.update(user.id, {
            username,
            displayName: displayName || user.displayName,
            ...(await this.hashPassword(password)),
            isGuest: false,
        });
        await this.sessions.create({ token, userId: user.id, expiresAt: Date.now() + SESSION_TTL_MS });
        return { token, user: toPublicUser(upgraded) };
    }

    async login(body: unknown): Promise<AuthResponse> {
        const { username, password } = this.parseCredentials(body, false);
        const user = await this.users.findByUsername(username);
        if (!user || !(await this.passwordMatches(user, password))) throw new UnauthorizedException('Invalid username or password');
        return { token: await this.startSession(user), user: toPublicUser(user) };
    }

    async logout(token: string): Promise<void> {
        await this.sessions.delete(token);
    }

    /** The user a session token belongs to, or null if the token is unknown or expired. */
    async userForToken(token: string | undefined | null): Promise<User | null> {
        if (!token) return null;
        const session = await this.sessions.find(token);
        return session ? this.users.findById(session.userId) : null;
    }

    private async startSession(user: User, ttlMs = SESSION_TTL_MS): Promise<string> {
        const token = randomBytes(TOKEN_BYTES).toString('base64url');
        await this.sessions.create({ token, userId: user.id, expiresAt: Date.now() + ttlMs });
        return token;
    }

    private async hashPassword(password: string): Promise<{ passwordHash: string; passwordSalt: string }> {
        const salt = randomBytes(SALT_BYTES);
        const hash = await scryptAsync(password, salt, KEY_LENGTH);
        return { passwordHash: hash.toString('base64'), passwordSalt: salt.toString('base64') };
    }

    private async assertUsernameFree(username: string): Promise<void> {
        if (await this.users.findByUsername(username)) throw new ConflictException('That username is taken');
    }

    private async passwordMatches(user: User, password: string): Promise<boolean> {
        const expected = Buffer.from(user.passwordHash, 'base64');
        const actual = await scryptAsync(password, Buffer.from(user.passwordSalt, 'base64'), KEY_LENGTH);
        return expected.length === actual.length && timingSafeEqual(expected, actual);
    }

    private parseCredentials(body: unknown, registering: boolean): Credentials {
        const input = (body ?? {}) as Record<string, unknown>;
        const username = typeof input['username'] === 'string' ? input['username'].trim() : '';
        const password = typeof input['password'] === 'string' ? input['password'] : '';
        const displayName = typeof input['displayName'] === 'string' ? input['displayName'].trim() : undefined;

        if (!registering) {
            if (!username || !password) throw new BadRequestException('Username and password are required');
            return { username, password };
        }
        if (!USERNAME_PATTERN.test(username)) throw new BadRequestException('Usernames are 3-20 letters, digits or underscores');
        if (username.toLowerCase().startsWith(GUEST_USERNAME_PREFIX))
            throw new BadRequestException(`Usernames can’t start with "${GUEST_USERNAME_PREFIX}"`);
        if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
            throw new BadRequestException(`Passwords are ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} characters`);
        }
        if (displayName !== undefined && displayName.length > DISPLAY_NAME_MAX_LENGTH) {
            throw new BadRequestException(`Display names are at most ${DISPLAY_NAME_MAX_LENGTH} characters`);
        }
        return { username, password, displayName };
    }
}
