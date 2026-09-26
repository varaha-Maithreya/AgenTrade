import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import Redis from 'ioredis'
import { REDIS_PREFIX } from '../common/redis-keys'
import { GroupSessionState } from './group-chat.types'

@Injectable()
export class GroupSessionManager {
  private readonly logger = new Logger(GroupSessionManager.name)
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

  async getOrCreate(groupId: string): Promise<GroupSessionState> {
    const state = await this.readState(groupId)
    if (state) return state

    const defaultState: GroupSessionState = {
      groupId,
      selectedModel: 'auto',
      resetVersion: 0,
      nextEnqueueSeq: 0,
      nextProcessSeq: 1,
      updatedAt: Date.now(),
    }

    await this.writeState(defaultState)
    return defaultState
  }

  async setModel(groupId: string, model: string): Promise<GroupSessionState> {
    const state = await this.getOrCreate(groupId)
    const updated: GroupSessionState = {
      ...state,
      selectedModel: model,
      updatedAt: Date.now(),
    }
    await this.writeState(updated)
    return updated
  }

  async reset(groupId: string): Promise<GroupSessionState> {
    const state = await this.getOrCreate(groupId)
    const updated: GroupSessionState = {
      ...state,
      resetVersion: state.resetVersion + 1,
      updatedAt: Date.now(),
    }
    await this.writeState(updated)
    return updated
  }

  async allocateSeq(groupId: string): Promise<number> {
    await this.getOrCreate(groupId)
    const seq = await this.redis.incr(this.enqueueSeqKey(groupId))
    await this.redis.hset(this.stateKey(groupId), {
      nextEnqueueSeq: String(seq),
      updatedAt: String(Date.now()),
    })
    return seq
  }

  async getExpectedSeq(groupId: string): Promise<number> {
    await this.getOrCreate(groupId)
    const current = await this.redis.get(this.processSeqKey(groupId))
    const parsed = Number(current ?? '1')
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
  }

  async advanceExpectedSeq(groupId: string): Promise<number> {
    await this.getOrCreate(groupId)
    const value = await this.redis.incr(this.processSeqKey(groupId))
    await this.redis.hset(this.stateKey(groupId), {
      nextProcessSeq: String(value),
      updatedAt: String(Date.now()),
    })
    return value
  }

  buildMemoryIds(groupId: string, resetVersion: number): { userId: string; sessionId: string } {
    return {
      userId: `group:${groupId}`,
      sessionId: `group:${groupId}:v${resetVersion}`,
    }
  }

  private async readState(groupId: string): Promise<GroupSessionState | null> {
    try {
      const key = this.stateKey(groupId)
      const raw = await this.redis.hgetall(key)
      if (!raw || Object.keys(raw).length === 0) return null

      return {
        groupId,
        selectedModel: raw.selectedModel || 'auto',
        resetVersion: Number(raw.resetVersion ?? 0) || 0,
        nextEnqueueSeq: Number(raw.nextEnqueueSeq ?? 0) || 0,
        nextProcessSeq: Number(raw.nextProcessSeq ?? 1) || 1,
        updatedAt: Number(raw.updatedAt ?? Date.now()) || Date.now(),
      }
    } catch (err: any) {
      this.logger.error(`Failed to read group session state for ${groupId}: ${err.message}`)
      return null
    }
  }

  private async writeState(state: GroupSessionState): Promise<void> {
    try {
      const key = this.stateKey(state.groupId)
      await this.redis.hset(key, {
        selectedModel: state.selectedModel,
        resetVersion: String(state.resetVersion),
        nextEnqueueSeq: String(state.nextEnqueueSeq),
        nextProcessSeq: String(state.nextProcessSeq),
        updatedAt: String(state.updatedAt),
      })
      await this.redis.set(this.enqueueSeqKey(state.groupId), String(state.nextEnqueueSeq))
      await this.redis.set(this.processSeqKey(state.groupId), String(state.nextProcessSeq))
    } catch (err: any) {
      this.logger.error(`Failed to write group session state for ${state.groupId}: ${err.message}`)
    }
  }

  private stateKey(groupId: string): string {
    return `${REDIS_PREFIX}group-chat:${groupId}:state`
  }

  private enqueueSeqKey(groupId: string): string {
    return `${REDIS_PREFIX}group-chat:${groupId}:seq:enqueue`
  }

  private processSeqKey(groupId: string): string {
    return `${REDIS_PREFIX}group-chat:${groupId}:seq:process`
  }
}
