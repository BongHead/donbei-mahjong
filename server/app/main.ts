import { AppModule } from '@app/app.module.js';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

const DEFAULT_PORT = 3000;
const DEFAULT_CLIENT_ORIGIN = 'http://localhost:4200';

// Load server/.env when it exists (local development settings such as SEED_USERS).
try {
    process.loadEnvFile();
} catch {
    // No .env file: use the real environment.
}

async function bootstrap(): Promise<void> {
    const app = await NestFactory.create(AppModule);
    app.setGlobalPrefix('api');
    app.enableCors({ origin: process.env.CLIENT_ORIGIN ?? DEFAULT_CLIENT_ORIGIN });

    const port = Number(process.env.PORT ?? DEFAULT_PORT);
    await app.listen(port);
    Logger.log(`Server listening on http://localhost:${port}/api`, 'Bootstrap');
}

await bootstrap();
