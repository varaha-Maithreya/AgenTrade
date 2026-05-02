import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Prisma } from '@prisma/client'
import { REDIS_KEYS, REDIS_PREFIX } from '../common/redis-keys'
import { PrismaService } from '../prisma/prisma.service'
import Redis from 'ioredis'

export interface ToolCall {
  name: string
  params: Record<string, string>
  result?: string
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
  tools?: ToolCall[]
}

export interface SessionInfo {
  sessionId: string
  messageCount: number
  lastActivity: number
  summary?: string
}

export interface GroupMessageRecord {
  id: string
  groupId: string
  seq: number
  role: string
  content: string
  command: string | null
  createdAt: Date
}

export interface OutboundAuditRecord {
  id: string
  transport: string
  groupId: string
  recipient: string
  status: string
  attempts: number
  maxAttempts: number
  providerMessageId: string | null
  providerError: string | null
  queuedAt: Date
  sentAt: Date | null
  failedAt: Date | null
  deadLetteredAt: Date | null
  queueJobId: string | null
}

function toJsonValue(payload?: Record<string, unknown>) {
  if (payload === undefined) {
    return undefined
  }

  return JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue
}

/**
 * Conversation Memory Service — stores chat history in Redis with TTL.
 * Provides conversation context management, session tracking,
 * and auto-summarization for long conversations.
 */
@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name)
  private readonly redis: Redis | null
  private readonly ttl: number
  private readonly autoSummarizeThreshold: number

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    const redisHost = this.config.get<string>('REDIS_HOST', 'localhost')
    const redisPort = this.config.get<number>('REDIS_PORT', 6379)
    this.ttl = parseInt(this.config.get<string>('CHAT_MEMORY_TTL', '86400'), 10)
    this.autoSummarizeThreshold = parseInt(this.config.get<string>('CHAT_AUTO_SUMMARIZE_THRESHOLD', '20'), 10)

    try {
      this.redis = new Redis({
        host: redisHost,
        port: redisPort,
        maxRetriesPerRequest: 1,
        retryStrategy: (times) => {
          if (times > 3) return null
          return Math.min(times * 200, 2000)
        },
      })

      this.redis.on('error', (err) => {
        this.logger.error(`Redis connection error: ${err.message}`)
      })
    } catch (err: any) {
      this.logger.error(`Failed to initialize Redis: ${err.message}`)
      this.redis = null
    }
  }

  /**
   * Add a message to a conversation session.
   * Auto-summarizes if the session exceeds the message threshold.
   */
  async addMessage(userId: string, sessionId: string, message: ChatMessage): Promise<void> {
    if (!this.redis) {
      this.logger.warn('Redis not available, message not stored')
      return
    }

    try {
      const key = this.getSessionKey(userId, sessionId)
      await this.redis.rpush(key, JSON.stringify(message))
      await this.redis.expire(key, this.ttl)

      const messageCount = await this.redis.llen(key)

      if (messageCount >= this.autoSummarizeThreshold) {
        const existingSummary = await this.redis.get(this.getSummaryKey(userId, sessionId))
        if (!existingSummary) {
          await this.autoSummarize(userId, sessionId)
        }
      }

      await this.updateSessionIndex(userId, sessionId, messageCount)
    } catch (err: any) {
      this.logger.error(`Failed to add message for session ${sessionId}: ${err.message}`)
    }
  }

  /**
   * Get recent conversation history for a session.
   * Returns the most recent `limit` messages.
   */
  async getHistory(userId: string, sessionId: string, limit = 50): Promise<ChatMessage[]> {
    if (!this.redis) {
      this.logger.warn('Redis not available, returning empty history')
      return []
    }

    try {
      const key = this.getSessionKey(userId, sessionId)
      const start = Math.max(0, -limit)
      const rawMessages = await this.redis.lrange(key, start, -1)
      return rawMessages.map((raw) => JSON.parse(raw) as ChatMessage)
    } catch (err: any) {
      this.logger.error(`Failed to get history for session ${sessionId}: ${err.message}`)
      return []
    }
  }

  /**
   * Get recent conversation context formatted for LLM prompt.
   * Includes system message, session summary (if available), and recent messages.
   * Respects maxTokens by limiting message count.
   */
  async getContextForLLM(userId: string, sessionId: string, maxTokens = 4000): Promise<string> {
    const history = await this.getHistory(userId, sessionId, 30)
    const summary = await this.getSessionSummary(userId, sessionId)

    let context = ''

    if (summary) {
      context += `[Previous conversation summary]\n${summary}\n\n`
    }

    const recentMessages = history.slice(-20)

    for (const msg of recentMessages) {
      const roleLabel = msg.role === 'user' ? 'User' : 'Assistant'
      context += `${roleLabel}: ${msg.content}\n`

      if (msg.tools && msg.tools.length > 0) {
        for (const tool of msg.tools) {
          context += `[Tool: ${tool.name}(${JSON.stringify(tool.params)})]\n`
        }
      }
    }

    if (context.length > maxTokens * 4) {
      context = context.slice(-maxTokens * 4)
    }

    return context
  }

  /**
   * List all active sessions for a user.
   */
  async listSessions(userId: string): Promise<SessionInfo[]> {
    if (!this.redis) {
      this.logger.warn('Redis not available, returning empty session list')
      return []
    }

    try {
      const indexKey = this.getIndexKey(userId)
      const indexedData = await this.redis.hgetall(indexKey)
      const sessions: SessionInfo[] = []

      for (const [sessionId, rawMeta] of Object.entries(indexedData)) {
        try {
          const meta = JSON.parse(rawMeta)
          const summary = await this.redis.get(this.getSummaryKey(userId, sessionId))
          
          sessions.push({
            sessionId,
            messageCount: meta.messageCount || 0,
            lastActivity: meta.lastActivity || Date.now(),
            summary: summary || undefined,
          })
        } catch (err) {
          // Skip corrupted entries
        }
      }

      // Sort by last activity (newest first)
      sessions.sort((a, b) => b.lastActivity - a.lastActivity)
      return sessions
    } catch (err: any) {
      this.logger.error(`Failed to list sessions for user ${userId}: ${err.message}`)
      return []
    }
  }

  /**
   * Delete a conversation session and all its data.
   */
  async deleteSession(userId: string, sessionId: string): Promise<void> {
    if (!this.redis) {
      this.logger.warn('Redis not available, session not deleted')
      return
    }

    try {
      const key = this.getSessionKey(userId, sessionId)
      const summaryKey = this.getSummaryKey(userId, sessionId)
      const indexKey = this.getIndexKey(userId)

      await this.redis.del(key, summaryKey)
      await this.redis.hdel(indexKey, sessionId)

      this.logger.log(`Deleted session ${sessionId} for user ${userId}`)
    } catch (err: any) {
      this.logger.error(`Failed to delete session ${sessionId}: ${err.message}`)
    }
  }

  /**
   * Get or generate a summary for a conversation session.
   */
  async getSessionSummary(userId: string, sessionId: string): Promise<string> {
    if (!this.redis) {
      return ''
    }

    try {
      const summaryKey = this.getSummaryKey(userId, sessionId)
      const existing = await this.redis.get(summaryKey)

      if (existing) {
        return existing
      }

      const history = await this.getHistory(userId, sessionId, 50)
      if (history.length < 3) {
        return ''
      }

      const summary = await this.generateSummary(history)
      if (summary) {
        await this.redis.setex(summaryKey, this.ttl, summary)
      }

      return summary || ''
    } catch (err: any) {
      this.logger.error(`Failed to get session summary for ${sessionId}: ${err.message}`)
      return ''
    }
  }

  /**
   * Auto-summarize a session when it exceeds the message threshold.
   * Creates a concise summary of the conversation for future context.
   */
  private async autoSummarize(userId: string, sessionId: string): Promise<void> {
    try {
      const history = await this.getHistory(userId, sessionId, 100)
      const summary = await this.generateSummary(history)

      if (summary) {
        const summaryKey = this.getSummaryKey(userId, sessionId)
        await this.redis.setex(summaryKey, this.ttl, summary)
        this.logger.log(`Auto-generated summary for session ${sessionId}`)
      }
    } catch (err: any) {
      this.logger.error(`Failed to auto-summarize session ${sessionId}: ${err.message}`)
    }
  }

  /**
   * Generate a summary from conversation history.
   * Uses simple extraction-based summarization (no LLM call to avoid circular dependency).
   */
  private async generateSummary(history: ChatMessage[]): Promise<string> {
    const userMessages = history.filter((m) => m.role === 'user').map((m) => m.content)
    const assistantMessages = history.filter((m) => m.role === 'assistant').map((m) => m.content)

    if (userMessages.length === 0) return ''

    const topics = this.extractTopics(userMessages)
    const keyQuestions = userMessages.filter((m) => m.includes('?')).slice(-3)

    let summary = 'Conversation covered: '
    if (topics.length > 0) {
      summary += topics.join(', ')
    } else {
      summary += userMessages.slice(0, 2).map((m) => m.slice(0, 80)).join('; ')
    }

    if (keyQuestions.length > 0) {
      summary += `. Key questions: ${keyQuestions.map((q) => q.slice(0, 100)).join('; ')}`
    }

    if (assistantMessages.length > 0) {
      const lastResponse = assistantMessages[assistantMessages.length - 1]
      summary += `. Last response covered: ${lastResponse.slice(0, 150)}`
    }

    return summary
  }

  /**
   * Extract key topics from user messages.
   */
  private extractTopics(messages: string[]): string[] {
    const topics: string[] = []
    const tickerPattern = /\b([A-Z]{1,5})\b/g
    const tickers = new Set<string>()

    for (const msg of messages) {
      const matches = msg.match(tickerPattern)
      if (matches) {
        for (const ticker of matches) {
          if (ticker.length >= 2 && ticker.length <= 5) {
            tickers.add(ticker)
          }
        }
      }
    }

    if (tickers.size > 0) {
      topics.push(`tickers: ${Array.from(tickers).slice(0, 5).join(', ')}`)
    }

    const topicKeywords = ['portfolio', 'analysis', 'price', 'signal', 'technical', 'fundamental', 'insider', 'risk', 'recommendation', 'market']
    const foundTopics = topicKeywords.filter((keyword) => messages.some((m) => m.toLowerCase().includes(keyword)))

    if (foundTopics.length > 0) {
      topics.push(`topics: ${foundTopics.slice(0, 5).join(', ')}`)
    }

    return topics
  }

  /**
   * Update the session index for faster listing.
   */
  private async updateSessionIndex(userId: string, sessionId: string, messageCount: number): Promise<void> {
    if (!this.redis) return

    try {
      const indexKey = this.getIndexKey(userId)
      const lastActivity = Date.now()
      await this.redis.hset(indexKey, sessionId, JSON.stringify({
        messageCount,
        lastActivity,
      }))
      await this.redis.expire(indexKey, this.ttl)
    } catch (err: any) {
      this.logger.error(`Failed to update session index: ${err.message}`)
    }
  }

  /**
   * Set the current activity/thinking step for a session.
   */
  async setActivity(userId: string, sessionId: string, activity: string): Promise<void> {
    if (!this.redis) return
    try {
      const key = `${REDIS_PREFIX}chat:${userId}:${sessionId}:activity`
      await this.redis.setex(key, 300, activity) // 5 minute TTL for activity
    } catch (err: any) {
      this.logger.error(`Failed to set activity for ${sessionId}: ${err.message}`)
    }
  }

  /**
   * Get the current activity for a session.
   */
  async getActivity(userId: string, sessionId: string): Promise<string | null> {
    if (!this.redis) return null
    try {
      const key = `${REDIS_PREFIX}chat:${userId}:${sessionId}:activity`
      return await this.redis.get(key)
    } catch (err: any) {
      return null
    }
  }

  /**
   * Durable mirror: upsert the current group session state.
   */
  async upsertGroupSession(groupId: string, selectedModel: string, resetVersion: number): Promise<void> {
    try {
      await this.prisma.groupChatSession.upsert({
        where: { groupId },
        create: {
          groupId,
          selectedModel,
          resetVersion,
          lastMessageAt: new Date(),
        },
        update: {
          selectedModel,
          resetVersion,
          lastMessageAt: new Date(),
        },
      })
    } catch (err: any) {
      this.logger.warn(`Group session mirror skipped for ${groupId}: ${err.message}`)
    }
  }

  /**
   * Durable mirror: append one group message record.
   */
  async appendGroupMessage(
    groupId: string,
    seq: number,
    role: 'user' | 'assistant' | 'system',
    content: string,
    command?: string | null,
    rawPayload?: Record<string, unknown>,
  ): Promise<void> {
    try {
      const session = await this.prisma.groupChatSession.upsert({
        where: { groupId },
        create: {
          groupId,
          selectedModel: 'auto',
          resetVersion: 0,
          lastMessageAt: new Date(),
        },
        update: {
          lastMessageAt: new Date(),
        },
      })

      await this.prisma.groupChatMessage.create({
        data: {
          sessionId: session.id,
          groupId,
          seq,
          role,
          content,
          command: command || null,
          rawPayload: toJsonValue(rawPayload),
        },
      })
    } catch (err: any) {
      this.logger.warn(`Group message mirror skipped for ${groupId}#${seq}:${role}: ${err.message}`)
    }
  }

  /**
   * Read mirrored group messages in reverse chronology.
   */
  async getGroupMessages(groupId: string, limit = 50): Promise<GroupMessageRecord[]> {
    try {
      const rows = await this.prisma.groupChatMessage.findMany({
        where: { groupId },
        orderBy: [{ createdAt: 'desc' }],
        take: Math.max(1, Math.min(limit, 200)),
      })

      return rows.map(row => ({
        id: row.id,
        groupId: row.groupId,
        seq: row.seq,
        role: row.role,
        content: row.content,
        command: row.command,
        createdAt: row.createdAt,
      }))
    } catch (err: any) {
      this.logger.warn(`Failed to fetch mirrored group messages for ${groupId}: ${err.message}`)
      return []
    }
  }

  async createOutboundAudit(
    transport: string,
    groupId: string,
    recipient: string,
    messageText: string,
    payload?: Record<string, unknown>,
    correlationMessageId?: string,
  ): Promise<string> {
    const row = await this.prisma.outboundSendAudit.create({
      data: {
        transport,
        groupId,
        recipient,
        messagePreview: messageText.slice(0, 300),
        payloadJson: toJsonValue(payload),
        status: 'QUEUED',
        correlationMessageId: correlationMessageId || null,
      },
      select: { id: true },
    })
    return row.id
  }

  async attachOutboundQueueJob(auditId: string, queueJobId: string, maxAttempts: number): Promise<void> {
    await this.prisma.outboundSendAudit.update({
      where: { id: auditId },
      data: {
        queueJobId,
        maxAttempts,
      },
    })
  }

  async markOutboundAttempt(auditId: string, attempts: number): Promise<void> {
    await this.prisma.outboundSendAudit.update({
      where: { id: auditId },
      data: {
        attempts,
        firstAttemptAt: attempts > 0 ? new Date() : undefined,
      },
    })
  }

  async markOutboundSent(auditId: string, providerMessageId?: string): Promise<void> {
    await this.prisma.outboundSendAudit.update({
      where: { id: auditId },
      data: {
        status: 'SENT',
        providerMessageId: providerMessageId || null,
        providerError: null,
        sentAt: new Date(),
      },
    })
  }

  async markOutboundFailed(auditId: string, attempts: number, maxAttempts: number, providerError: string): Promise<void> {
    await this.prisma.outboundSendAudit.update({
      where: { id: auditId },
      data: {
        status: attempts >= maxAttempts ? 'FAILED' : 'RETRYING',
        attempts,
        maxAttempts,
        providerError,
        failedAt: new Date(),
      },
    })
  }

  async markOutboundDeadLetter(auditId: string, providerError: string): Promise<void> {
    await this.prisma.outboundSendAudit.update({
      where: { id: auditId },
      data: {
        status: 'DEAD_LETTER',
        providerError,
        deadLetteredAt: new Date(),
      },
    })
  }

  async getLastOutboundAudit(transport?: string): Promise<OutboundAuditRecord | null> {
    const row = await this.prisma.outboundSendAudit.findFirst({
      where: transport ? { transport } : undefined,
      orderBy: [{ queuedAt: 'desc' }],
    })

    if (!row) return null
    return {
      id: row.id,
      transport: row.transport,
      groupId: row.groupId,
      recipient: row.recipient,
      status: row.status,
      attempts: row.attempts,
      maxAttempts: row.maxAttempts,
      providerMessageId: row.providerMessageId,
      providerError: row.providerError,
      queuedAt: row.queuedAt,
      sentAt: row.sentAt,
      failedAt: row.failedAt,
      deadLetteredAt: row.deadLetteredAt,
      queueJobId: row.queueJobId,
    }
  }

  private getSessionKey(userId: string, sessionId: string): string {
    return REDIS_KEYS.chatSession(userId, sessionId) + ':messages'
  }

  private getSummaryKey(userId: string, sessionId: string): string {
    return REDIS_KEYS.chatSummary(userId, sessionId)
  }

  private getIndexKey(userId: string): string {
    return REDIS_KEYS.chatIndex(userId)
  }
}
