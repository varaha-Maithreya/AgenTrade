import { Injectable } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { InboundGroupMessageDto } from './dto/inbound-group-message.dto'
import { OutboundSendJob } from './group-chat.types'
import { GroupSessionManager } from './group-session.manager'
import { MemoryService } from './memory.service'

@Injectable()
export class GroupChatQueueService {
  constructor(
    @InjectQueue('group-chat') private readonly queue: Queue,
    @InjectQueue('whatsapp-outbound') private readonly outboundQueue: Queue<OutboundSendJob>,
    private readonly sessions: GroupSessionManager,
    private readonly memory: MemoryService,
  ) {}

  async enqueueInbound(dto: InboundGroupMessageDto) {
    const seq = await this.sessions.allocateSeq(dto.groupId)
    const job = await this.queue.add(
      'group-message',
      {
        ...dto,
        seq,
        receivedAt: Date.now(),
      },
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true,
        removeOnFail: false,
        jobId: `${dto.groupId}:${dto.messageId || seq}`,
      },
    )

    return {
      accepted: true,
      groupId: dto.groupId,
      seq,
      jobId: String(job.id),
    }
  }

  async enqueueOutboundReply(payload: Omit<OutboundSendJob, 'auditId'>) {
    const auditId = await this.memory.createOutboundAudit(
      payload.transport,
      payload.groupId,
      payload.to,
      payload.text,
      payload,
      payload.correlationMessageId,
    )

    const job = await this.outboundQueue.add(
      'send-whatsapp',
      {
        ...payload,
        auditId,
      },
      {
        attempts: 5,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: true,
        removeOnFail: false,
      },
    )

    await this.memory.attachOutboundQueueJob(auditId, String(job.id), 5)
    return { auditId, jobId: String(job.id) }
  }
}
