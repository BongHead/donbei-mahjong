import { AppModule } from '@app/app.module.js';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';

describe('App (e2e)', () => {
    let app: INestApplication<App>;

    beforeEach(async () => {
        const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
        app = moduleFixture.createNestApplication();
        app.setGlobalPrefix('api');
        await app.init();
    });

    afterEach(async () => {
        await app.close();
    });

    it('GET /api/health', async () => {
        const response = await request(app.getHttpServer()).get('/api/health').expect(200);
        expect(response.body).toMatchObject({ status: 'ok', tileCount: 136 });
    });
});
