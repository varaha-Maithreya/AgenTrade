export interface GroupSessionState {
  groupId: string
  selectedModel: string
  resetVersion: number
  nextEnqueueSeq: number
  nextProcessSeq: number
  updatedAt: number
}

export interface InboundGroupPayload extends Record<string, unknown> {
  groupId: string
  message: string
  senderId?: string
  messageId?: string
  metadata?: Record<string, unknown>
}

export interface GroupChatJob extends InboundGroupPayload {
  seq: number
  receivedAt: number
}

export interface GroupCommandResult {
  handled: boolean
  reply?: string
}

export interface GateDecision {
  shouldProcess: boolean
  normalizedMessage: string
  reason: 'direct_chat' | 'prefix' | 'mention' | 'command' | 'ignored_group_message'
}

export interface OutboundSendJob {
  transport: 'whatsapp'
  groupId: string
  to: string
  phoneNumberId: string
  text: string
  contextMessageId?: string
  correlationMessageId?: string
  auditId: string
}
