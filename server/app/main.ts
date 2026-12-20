import '@app/load-env.js';
import { AppModule } from '@app/app.module.js';
import { clientOrigins } from '@app/shared/client-origins.js';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

const DEFAULT_PORT = 3000;

async function bootstrap(): Promise<void> {
    const app = await NestFactory.create(AppModule);
    app.setGlobalPrefix('api');
    app.enableCors({ origin: clientOrigins() });

    const port = Number(process.env.PORT ?? DEFAULT_PORT);
    await app.listen(port);
    Logger.log(`Server listening on http://localhost:${port}/api`, 'Bootstrap');
}

await bootstrap();
