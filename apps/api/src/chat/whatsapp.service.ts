import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'
import { createHmac, timingSafeEqual } from 'crypto'
import { InboundGroupMessageDto } from './dto/inbound-group-message.dto'

export interface WhatsAppSendResult {
  ok: boolean
  providerMessageId?: string
  error?: string
}

export interface WhatsAppStatusSnapshot {
  webhook: {
    lastInboundAt: string | null
    lastSignatureFailureAt: string | null
    inboundAccepted24h: number
    inboundRejected24h: number
    lastError: string | null
  }
  outbound: {
    lastSendAt: string | null
    lastStatus: 'ok' | 'failed' | null
    lastTo: string | null
    providerMessageId: string | null
    lastError: string | null
  }
}

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name)
  private readonly status: WhatsAppStatusSnapshot = {
    webhook: {
      lastInboundAt: null,
      lastSignatureFailureAt: null,
      inboundAccepted24h: 0,
      inboundRejected24h: 0,
      lastError: null,
    },
    outbound: {
      lastSendAt: null,
      lastStatus: null,
      lastTo: null,
      providerMessageId: null,
      lastError: null,
    },
  }

  constructor(private readonly config: ConfigService) {}

  get verifyToken(): string {
    return this.config.get<string>('WHATSAPP_VERIFY_TOKEN', '')
  }

  get appSecret(): string {
    return this.config.get<string>('WHATSAPP_APP_SECRET', '')
  }

  get graphApiVersion(): string {
    return this.config.get<string>('WHATSAPP_GRAPH_API_VERSION', 'v23.0')
  }

  get accessToken(): string {
    return this.config.get<string>('WHATSAPP_ACCESS_TOKEN', '')
  }

  validateWebhookSignature(signatureHeader: string | undefined, rawBody: Buffer | undefined): boolean {
    if (!this.appSecret) return true
    if (!signatureHeader || !rawBody) return false

    const [algo, hash] = signatureHeader.split('=')
    if (algo !== 'sha256' || !hash) return false

    const expected = createHmac('sha256', this.appSecret).update(rawBody).digest('hex')
    const lhs = Buffer.from(hash, 'utf8')
    const rhs = Buffer.from(expected, 'utf8')
    if (lhs.length !== rhs.length) {
      this.recordSignatureFailure('Signature length mismatch')
      return false
    }

    const valid = timingSafeEqual(lhs, rhs)
    if (!valid) {
      this.recordSignatureFailure('Signature validation failed')
    }
    return valid
  }

  mapWebhookToInbound(payload: any): InboundGroupMessageDto[] {
    const out: InboundGroupMessageDto[] = []
    const entries = Array.isArray(payload?.entry) ? payload.entry : []

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : []
      for (const change of changes) {
        const value = change?.value ?? {}
        const metadata = value?.metadata ?? {}
        const phoneNumberId = String(metadata?.phone_number_id ?? '').trim()
        const displayNumber = String(metadata?.display_phone_number ?? '').trim()
        const messages = Array.isArray(value?.messages) ? value.messages : []

        for (const msg of messages) {
          if (!msg || msg.type !== 'text') continue
          const text = String(msg?.text?.body ?? '').trim()
          if (!text) continue

          const from = String(msg?.from ?? '').trim()
          if (!from) continue

          const explicitGroupId = String(msg?.context?.group_id ?? msg?.group?.id ?? '').trim()
          const groupId = explicitGroupId || `wa:${from}`
          const isGroupChat = Boolean(explicitGroupId)
          const mentions = Array.isArray(msg?.context?.mentioned)
            ? msg.context.mentioned.map((m: any) => String(m ?? '').trim()).filter(Boolean)
            : []

          out.push({
            groupId,
            message: text,
            senderId: from,
            messageId: String(msg?.id ?? ''),
            metadata: {
              transport: 'whatsapp',
              whatsapp: {
                phoneNumberId,
                displayNumber,
                from,
                groupId: explicitGroupId || null,
                isGroupChat,
                chatType: isGroupChat ? 'group' : 'direct',
                mentions,
                messageId: String(msg?.id ?? ''),
                timestamp: String(msg?.timestamp ?? ''),
              },
            },
          })
        }
      }
    }

    return out
  }

  async sendText(phoneNumberId: string, to: string, text: string, contextMessageId?: string): Promise<WhatsAppSendResult> {
    if (!phoneNumberId) return { ok: false, error: 'Missing WhatsApp phone number id' }
    if (!to) return { ok: false, error: 'Missing destination number' }
    if (!this.accessToken) return { ok: false, error: 'Missing WHATSAPP_ACCESS_TOKEN' }

    const url = `https://graph.facebook.com/${this.graphApiVersion}/${phoneNumberId}/messages`
    const payload: any = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: {
        preview_url: false,
        body: text.slice(0, 4096),
      },
    }

    if (contextMessageId) {
      payload.context = { message_id: contextMessageId }
    }

    try {
      const res = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      })

      const providerMessageId = res.data?.messages?.[0]?.id
      this.recordOutboundSuccess(to, providerMessageId)
      return { ok: true, providerMessageId }
    } catch (err: any) {
      const providerError = err?.response?.data?.error?.message || err.message || 'Unknown WhatsApp send error'
      this.logger.warn(`WhatsApp send failed: ${providerError}`)
      this.recordOutboundFailure(providerError)
      return { ok: false, error: providerError }
    }
  }

  recordInboundAccepted(count: number): void {
    this.status.webhook.lastInboundAt = new Date().toISOString()
    this.status.webhook.inboundAccepted24h += Math.max(0, count)
  }

  recordSignatureFailure(error: string): void {
    this.status.webhook.lastSignatureFailureAt = new Date().toISOString()
    this.status.webhook.lastError = error
    this.status.webhook.inboundRejected24h += 1
  }

  recordOutboundSuccess(to: string, providerMessageId?: string): void {
    this.status.outbound.lastSendAt = new Date().toISOString()
    this.status.outbound.lastStatus = 'ok'
    this.status.outbound.lastTo = to
    this.status.outbound.providerMessageId = providerMessageId || null
    this.status.outbound.lastError = null
  }

  recordOutboundFailure(error: string): void {
    this.status.outbound.lastSendAt = new Date().toISOString()
    this.status.outbound.lastStatus = 'failed'
    this.status.outbound.lastError = error
  }

  getStatusSnapshot(): WhatsAppStatusSnapshot {
    return this.status
  }
}
