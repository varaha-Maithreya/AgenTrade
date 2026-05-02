import { Body, Controller, Get, Headers, HttpCode, Logger, Post, Query, Req, UnauthorizedException } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Request } from 'express'
import { Queue } from 'bullmq'
import { GroupChatQueueService } from './group-chat.queue.service'
import { MemoryService } from './memory.service'
import { WhatsAppService } from './whatsapp.service'

@Controller('api/chat/whatsapp')
export class WhatsAppController {
  private readonly logger = new Logger(WhatsAppController.name)

  constructor(
    private readonly whatsappService: WhatsAppService,
    private readonly groupQueue: GroupChatQueueService,
    private readonly memory: MemoryService,
    @InjectQueue('whatsapp-outbound') private readonly outboundQueue: Queue,
  ) {}

  /**
   * Meta webhook verification challenge.
   */
  @Get('webhook')
  verifyWebhook(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
  ) {
    if (mode !== 'subscribe') {
      return { error: 'Invalid mode' }
    }

    if (!this.whatsappService.verifyToken || token !== this.whatsappService.verifyToken) {
      throw new UnauthorizedException('Invalid verify token')
    }

    return challenge || ''
  }

  /**
   * Inbound WhatsApp webhook -> group chat queue messages.
   */
  @Post('webhook')
  @HttpCode(200)
  async inboundWebhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-hub-signature-256') signature?: string,
    @Body() body?: any,
  ) {
    const signatureOk = this.whatsappService.validateWebhookSignature(signature, req.rawBody)
    if (!signatureOk) {
      this.whatsappService.recordSignatureFailure('Invalid webhook signature')
      throw new UnauthorizedException('Invalid webhook signature')
    }

    const inbound = this.whatsappService.mapWebhookToInbound(body)
    if (inbound.length === 0) {
      return { ok: true, accepted: 0 }
    }

    const results = [] as Array<{ groupId: string; seq: number; jobId: string }>
    for (const msg of inbound) {
      const queued = await this.groupQueue.enqueueInbound(msg)
      results.push({ groupId: queued.groupId, seq: queued.seq, jobId: queued.jobId })
    }

    this.whatsappService.recordInboundAccepted(results.length)

    this.logger.log(`Accepted ${results.length} WhatsApp message(s)`)
    return { ok: true, accepted: results.length, jobs: results }
  }

  @Get('status')
  async status() {
    const queue = {
      waiting: await this.outboundQueue.getWaitingCount(),
      active: await this.outboundQueue.getActiveCount(),
      delayed: await this.outboundQueue.getDelayedCount(),
      failed: await this.outboundQueue.getFailedCount(),
    }

    const lastOutboundAudit = await this.memory.getLastOutboundAudit('whatsapp')

    return {
      ok: true,
      status: this.whatsappService.getStatusSnapshot(),
      queue,
      lastOutboundAudit,
      timestamp: new Date().toISOString(),
    }
  }
}
