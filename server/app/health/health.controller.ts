import type { HealthResponse } from '@common/api/health.js';
import { TILE_COUNT } from '@common/tiles/tile.js';
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
    @Get()
    getHealth(): HealthResponse {
        return { status: 'ok', uptimeSeconds: Math.round(process.uptime()), tileCount: TILE_COUNT };
    }
}
