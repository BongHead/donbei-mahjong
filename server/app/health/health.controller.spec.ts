import { HealthController } from '@app/health/health.controller.js';
import { Test } from '@nestjs/testing';

describe('HealthController', () => {
    let controller: HealthController;

    beforeEach(async () => {
        const moduleRef = await Test.createTestingModule({ controllers: [HealthController] }).compile();
        controller = moduleRef.get(HealthController);
    });

    it('reports ok and the shared tile count', () => {
        const health = controller.getHealth();
        expect(health.status).toBe('ok');
        expect(health.tileCount).toBe(136);
    });
});
