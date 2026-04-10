import { Controller, Get } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { HealthService } from './health.service'
import { SkipRateLimit } from '../middleware/rate-limit'

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private healthService: HealthService) {}

  @SkipRateLimit()
  @ApiOperation({ summary: 'Full health check including all dependencies' })
  @Get()
  async check() {
    return this.healthService.check()
  }

  @SkipRateLimit()
  @ApiOperation({ summary: 'Readiness probe - checks if app is ready to serve traffic' })
  @Get('ready')
  async readiness() {
    const result = await this.healthService.check()
    const isReady = result.status !== 'down'
    return {
      status: isReady ? 'ready' : 'not_ready',
      checks: result.checks,
    }
  }

  @SkipRateLimit()
  @ApiOperation({ summary: 'Liveness probe - checks if app process is running' })
  @Get('live')
  async liveness() {
    return { status: 'alive', uptime: process.uptime() }
  }
}
