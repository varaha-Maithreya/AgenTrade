import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq'
import { Injectable, Logger } from '@nestjs/common'
import { Job, Queue } from 'bullmq'
import { ChatService } from './chat.service'
import { GroupChatJob } from './group-chat.types'
import { CopilotCliService } from './copilot-cli.service'
import { GroupCommandService } from './group-command.service'
import { GroupChatQueueService } from './group-chat.queue.service'
import { GroupSessionManager } from './group-session.manager'
import { MemoryService } from './memory.service'

@Injectable()
@Processor('group-chat')
export class GroupChatProcessor extends WorkerHost {
  private readonly logger = new Logger(GroupChatProcessor.name)

  constructor(
    private readonly sessions: GroupSessionManager,
    private readonly commands: GroupCommandService,
    private readonly chat: ChatService,
    private readonly memory: MemoryService,
    private readonly groupQueue: GroupChatQueueService,
    @InjectQueue('group-chat') private readonly queue: Queue<GroupChatJob>,
  ) {
    super()
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error) {
    this.logger.error(`Group job ${job.id} failed: ${error.message}`)
  }

  async process(job: Job<GroupChatJob>): Promise<void> {
    const payload = job.data
    if (!payload?.groupId || !payload?.message?.trim()) {
      return
    }

    const expected = await this.sessions.getExpectedSeq(payload.groupId)
    if (payload.seq !== expected) {
      await this.requeueOutOfOrder(payload)
      return
    }

    try {
      const state = await this.sessions.getOrCreate(payload.groupId)
      const ids = this.sessions.buildMemoryIds(payload.groupId, state.resetVersion)

      await this.memory.setActivity(ids.userId, ids.sessionId, `Processing message #${payload.seq}`)
      await this.memory.upsertGroupSession(payload.groupId, state.selectedModel, state.resetVersion)

      await this.memory.appendGroupMessage(
        payload.groupId,
        payload.seq,
        'user',
        payload.message,
        payload.message.startsWith('/') ? payload.message.split(/\s+/)[0] : null,
        payload,
      )

      const gate = this.commands.evaluateGate(payload)
      if (!gate.shouldProcess) {
        await this.memory.appendGroupMessage(
          payload.groupId,
          payload.seq,
          'system',
          `Message ignored by gate: ${gate.reason}`,
          null,
          { reason: gate.reason },
        )
        await this.sessions.advanceExpectedSeq(payload.groupId)
        await this.memory.setActivity(ids.userId, ids.sessionId, 'Idle')
        return
      }

      const command = await this.commands.tryHandle({
        ...payload,
        message: gate.normalizedMessage,
      })
      if (command.handled) {
        const response = command.reply || 'Done.'

        await this.memory.addMessage(ids.userId, ids.sessionId, {
          role: 'assistant',
          content: response,
          timestamp: Date.now(),
        })

        await this.memory.appendGroupMessage(
          payload.groupId,
          payload.seq,
          'assistant',
          response,
          payload.message.startsWith('/') ? payload.message.split(/\s+/)[0] : null,
          { source: 'command' },
        )

        await this.enqueueTransportReply(payload, response)

        await this.sessions.advanceExpectedSeq(payload.groupId)
        await this.memory.setActivity(ids.userId, ids.sessionId, 'Idle')
        return
      }

      await this.memory.addMessage(ids.userId, ids.sessionId, {
        role: 'user',
        content: gate.normalizedMessage,
        timestamp: Date.now(),
      })

      const history = await this.memory.getHistory(ids.userId, ids.sessionId, 20)
      const result = await this.chat.chat(gate.normalizedMessage, history, ids.userId, ids.sessionId)

      await this.memory.addMessage(ids.userId, ids.sessionId, {
        role: 'assistant',
        content: result.response,
        timestamp: Date.now(),
      })

      await this.memory.appendGroupMessage(
        payload.groupId,
        payload.seq,
        'assistant',
        result.response,
        null,
        { toolsUsed: result.toolsUsed, model: state.selectedModel },
      )

      await this.enqueueTransportReply(payload, result.response)

      await this.sessions.advanceExpectedSeq(payload.groupId)
      await this.memory.setActivity(ids.userId, ids.sessionId, 'Idle')
    } catch (err: any) {
      this.logger.error(`Failed processing group ${payload.groupId} seq ${payload.seq}: ${err.message}`)
      await this.sessions.advanceExpectedSeq(payload.groupId)
    }
  }

  private async requeueOutOfOrder(payload: GroupChatJob): Promise<void> {
    await this.queue.add(
      'group-message',
      payload,
      {
        delay: 750,
        removeOnComplete: true,
        removeOnFail: false,
      },
    )
  }

  private async enqueueTransportReply(payload: GroupChatJob, text: string): Promise<void> {
    const transport = String(payload?.metadata?.transport ?? '')
    if (transport !== 'whatsapp') return

    const wa = payload?.metadata?.whatsapp as Record<string, unknown> | undefined
    const phoneNumberId = String(wa?.phoneNumberId ?? '')
    const to = String(wa?.from ?? payload.senderId ?? '')
    const contextMessageId = String(wa?.messageId ?? payload.messageId ?? '')

    if (!phoneNumberId || !to) return
    await this.groupQueue.enqueueOutboundReply({
      transport: 'whatsapp',
      groupId: payload.groupId,
      to,
      phoneNumberId,
      text,
      contextMessageId: contextMessageId || undefined,
      correlationMessageId: payload.messageId,
    })
  }
}
