import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import Redis from 'ioredis'

const WEBULL_RUNTIME_KEY = 'webull:runtime:config'

export interface WebullRuntimeConfig {
  appKey: string
  appSecret: string
  oauthClientId?: string
  oauthClientSecret?: string
  oauthRedirectUri?: string
  environment?: 'prod' | 'uat'
}

@Injectable()
export class WebullRuntimeConfigService {
  private readonly logger = new Logger(WebullRuntimeConfigService.name)
  private readonly redis: Redis

  constructor(private readonly config: ConfigService) {
    const redisUrl = this.config.get<string>('REDIS_URL') ?? 'redis://localhost:6379'
    this.redis = new Redis(redisUrl)
  }

  async setConfig(cfg: WebullRuntimeConfig): Promise<void> {
    await this.redis.set(WEBULL_RUNTIME_KEY, JSON.stringify(cfg))
  }

  async getConfig(): Promise<WebullRuntimeConfig | null> {
    try {
      const raw = await this.redis.get(WEBULL_RUNTIME_KEY)
      if (!raw) return null
      return JSON.parse(raw) as WebullRuntimeConfig
    } catch (err: any) {
      this.logger.warn(`Failed to read runtime Webull config: ${err?.message || err}`)
      return null
    }
  }

  async clearConfig(): Promise<void> {
    await this.redis.del(WEBULL_RUNTIME_KEY)
  }
}
