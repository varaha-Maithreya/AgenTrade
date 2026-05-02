import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq'
import { Injectable, Logger } from '@nestjs/common'
import { Job } from 'bullmq'
import { OutboundSendJob } from './group-chat.types'
import { MemoryService } from './memory.service'
import { WhatsAppService } from './whatsapp.service'

@Injectable()
@Processor('whatsapp-outbound')
export class WhatsAppOutboundProcessor extends WorkerHost {
  private readonly logger = new Logger(WhatsAppOutboundProcessor.name)

  constructor(
    private readonly whatsapp: WhatsAppService,
    private readonly memory: MemoryService,
  ) {
    super()
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<OutboundSendJob>, error: Error) {
    const attemptsMade = job.attemptsMade || 0
    const maxAttempts = job.opts.attempts || 1
    await this.memory.markOutboundFailed(job.data.auditId, attemptsMade, maxAttempts, error.message)

    if (attemptsMade >= maxAttempts) {
      await this.memory.markOutboundDeadLetter(job.data.auditId, error.message)
    }

    this.whatsapp.recordOutboundFailure(error.message)
    this.logger.warn(`Outbound job ${job.id} failed (${attemptsMade}/${maxAttempts}): ${error.message}`)
  }

  async process(job: Job<OutboundSendJob>): Promise<void> {
    const payload = job.data
    await this.memory.markOutboundAttempt(payload.auditId, job.attemptsMade + 1)

    const sent = await this.whatsapp.sendText(
      payload.phoneNumberId,
      payload.to,
      payload.text,
      payload.contextMessageId,
    )

    if (!sent.ok) {
      throw new Error(sent.error || 'Unknown outbound send error')
    }

    await this.memory.markOutboundSent(payload.auditId, sent.providerMessageId)
    this.whatsapp.recordOutboundSuccess(payload.to, sent.providerMessageId)
  }
}
