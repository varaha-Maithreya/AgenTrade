import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import Redis from 'ioredis'
import { REDIS_PREFIX } from '../common/redis-keys'

export interface CopilotCliSessionState {
  groupId: string
  model: string
  planMode: boolean
  commandHints: string[]
  updatedAt: number
}

@Injectable()
export class CopilotCliSessionManager {
  private readonly logger = new Logger(CopilotCliSessionManager.name)
  private readonly redis: Redis

  constructor(private readonly config: ConfigService) {
    const redisUrl = this.config.get<string>('REDIS_URL') || 'redis://localhost:6379'
    this.redis = new Redis(redisUrl)
    // Without a listener ioredis prints an unhandled-error stack on every reconnect attempt
    let lastRedisError = ''
    this.redis.on('error', (err: Error) => {
      if (err.message !== lastRedisError) this.logger.warn(`Redis error: ${err.message}`)
      lastRedisError = err.message
    })
    this.redis.on('ready', () => { lastRedisError = '' })
  }

  async getOrCreate(groupId: string): Promise<CopilotCliSessionState> {
    const existing = await this.read(groupId)
    if (existing) return existing

    const initial: CopilotCliSessionState = {
      groupId,
      model: this.config.get<string>('COPILOT_CLI_DEFAULT_MODEL', 'gemma-4-31b-it'),
      planMode: false,
      commandHints: [],
      updatedAt: Date.now(),
    }
    await this.write(initial)
    return initial
  }

  async setModel(groupId: string, model: string): Promise<CopilotCliSessionState> {
    const current = await this.getOrCreate(groupId)
    const next = { ...current, model, updatedAt: Date.now() }
    await this.write(next)
    return next
  }

  async setPlanMode(groupId: string, enabled: boolean): Promise<CopilotCliSessionState> {
    const current = await this.getOrCreate(groupId)
    const next = { ...current, planMode: enabled, updatedAt: Date.now() }
    await this.write(next)
    return next
  }

  async addCommandHint(groupId: string, command: string): Promise<CopilotCliSessionState> {
    const current = await this.getOrCreate(groupId)
    const nextHints = [...current.commandHints, command].slice(-6)
    const next = { ...current, commandHints: nextHints, updatedAt: Date.now() }
    await this.write(next)
    return next
  }

  async clearCommandHints(groupId: string): Promise<CopilotCliSessionState> {
    const current = await this.getOrCreate(groupId)
    const next = { ...current, commandHints: [], updatedAt: Date.now() }
    await this.write(next)
    return next
  }

  async reset(groupId: string): Promise<CopilotCliSessionState> {
    const model = this.config.get<string>('COPILOT_CLI_DEFAULT_MODEL', 'gemma-4-31b-it')
    const next: CopilotCliSessionState = {
      groupId,
      model,
      planMode: false,
      commandHints: [],
      updatedAt: Date.now(),
    }
    await this.write(next)
    return next
  }

  private async read(groupId: string): Promise<CopilotCliSessionState | null> {
    try {
      const raw = await this.redis.hgetall(this.key(groupId))
      if (!raw || Object.keys(raw).length === 0) return null

      return {
        groupId,
        model: raw.model || this.config.get<string>('COPILOT_CLI_DEFAULT_MODEL', 'gemma-4-31b-it'),
        planMode: raw.planMode === 'true',
        commandHints: raw.commandHints ? JSON.parse(raw.commandHints) : [],
        updatedAt: Number(raw.updatedAt || Date.now()),
      }
    } catch (err: any) {
      this.logger.warn(`Failed to read Copilot session for ${groupId}: ${err.message}`)
      return null
    }
  }

  private async write(state: CopilotCliSessionState): Promise<void> {
    try {
      await this.redis.hset(this.key(state.groupId), {
        model: state.model,
        planMode: String(state.planMode),
        commandHints: JSON.stringify(state.commandHints),
        updatedAt: String(state.updatedAt),
      })
    } catch (err: any) {
      this.logger.warn(`Failed to write Copilot session for ${state.groupId}: ${err.message}`)
    }
  }

  private key(groupId: string): string {
    return `${REDIS_PREFIX}copilot-cli:${groupId}:session`
  }
}
