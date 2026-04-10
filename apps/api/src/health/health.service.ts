import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import Redis from 'ioredis'
import { ConfigService } from '@nestjs/config'
import { HttpService } from '@nestjs/axios'
import { firstValueFrom } from 'rxjs'

export interface HealthStatus {
  status: 'ok' | 'degraded' | 'down'
  checks: {
    database: HealthCheck
    redis: HealthCheck
    nlpService: HealthCheck
  }
  uptime: number
  timestamp: string
}

export interface HealthCheck {
  status: 'up' | 'down'
  latency?: number
  error?: string
}

@Injectable()
export class HealthService implements OnModuleDestroy {
  private readonly logger = new Logger(HealthService.name)
  private redisClient: Redis | null = null

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private httpService: HttpService,
  ) {
    const redisHost = this.config.get<string>('REDIS_HOST', 'localhost')
    const redisPort = this.config.get<number>('REDIS_PORT', 6379)
    this.redisClient = new Redis({ host: redisHost, port: redisPort, maxRetriesPerRequest: 1 })
  }

  async onModuleDestroy() {
    if (this.redisClient) {
      await this.redisClient.quit()
    }
  }

  async check(): Promise<HealthStatus> {
    const [database, redis, nlpService] = await Promise.allSettled([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkNlpService(),
    ])

    const checks = {
      database: database.status === 'fulfilled' ? database.value : { status: 'down' as const, error: 'Check failed' },
      redis: redis.status === 'fulfilled' ? redis.value : { status: 'down' as const, error: 'Check failed' },
      nlpService: nlpService.status === 'fulfilled' ? nlpService.value : { status: 'down' as const, error: 'Check failed' },
    }

    const downCount = Object.values(checks).filter(c => c.status === 'down').length
    const status: HealthStatus['status'] = downCount === 0 ? 'ok' : downCount >= 2 ? 'down' : 'degraded'

    return {
      status,
      checks,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    }
  }

  private async checkDatabase(): Promise<HealthCheck> {
    const start = Date.now()
    try {
      await this.prisma.$queryRaw`SELECT 1`
      return { status: 'up', latency: Date.now() - start }
    } catch (error) {
      this.logger.error(`Database health check failed: ${(error as Error).message}`)
      return { status: 'down', latency: Date.now() - start, error: (error as Error).message }
    }
  }

  private async checkRedis(): Promise<HealthCheck> {
    if (!this.redisClient) {
      return { status: 'down', error: 'Redis client not initialized' }
    }
    const start = Date.now()
    try {
      await this.redisClient.ping()
      return { status: 'up', latency: Date.now() - start }
    } catch (error) {
      this.logger.error(`Redis health check failed: ${(error as Error).message}`)
      return { status: 'down', latency: Date.now() - start, error: (error as Error).message }
    }
  }

  private async checkNlpService(): Promise<HealthCheck> {
    const nlpUrl = this.config.get<string>('NLP_SERVICE_URL')
    if (!nlpUrl) {
      return { status: 'up', error: 'NLP service not configured (skipped)' }
    }
    const start = Date.now()
    try {
      const result = await firstValueFrom(
        this.httpService.get(`${nlpUrl}/health`, { timeout: 3000 }),
      )
      return { status: result.status === 200 ? 'up' : 'down', latency: Date.now() - start }
    } catch (error) {
      this.logger.error(`NLP service health check failed: ${(error as Error).message}`)
      return { status: 'down', latency: Date.now() - start, error: (error as Error).message }
    }
  }
}
