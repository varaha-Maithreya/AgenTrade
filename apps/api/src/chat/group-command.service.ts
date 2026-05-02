import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { spawn } from 'child_process'
import { MemoryService } from './memory.service'
import { GroupSessionManager } from './group-session.manager'
import { GateDecision, GroupChatJob, GroupCommandResult } from './group-chat.types'

@Injectable()
export class GroupCommandService {
  private readonly commandPrefix: string
  private readonly mentionToken: string
  private readonly opsRunningByGroup = new Map<string, boolean>()
  private readonly lastOpsStatusByGroup = new Map<string, string>()

  constructor(
    private readonly config: ConfigService,
    private readonly sessions: GroupSessionManager,
    private readonly memory: MemoryService,
  ) {
    this.commandPrefix = this.config.get<string>('WHATSAPP_BOT_PREFIX', '/ask')
    this.mentionToken = this.config.get<string>('WHATSAPP_BOT_MENTION', '@agentrade')
  }

  evaluateGate(job: GroupChatJob): GateDecision {
    const text = (job.message || '').trim()
    const wa = (job.metadata?.whatsapp as Record<string, unknown> | undefined) || {}
    const isGroupChat = Boolean(wa?.isGroupChat)

    if (!isGroupChat) {
      return { shouldProcess: true, normalizedMessage: text, reason: 'direct_chat' }
    }

    if (text.startsWith('/')) {
      return { shouldProcess: true, normalizedMessage: text, reason: 'command' }
    }

    if (this.commandPrefix && text.toLowerCase().startsWith(this.commandPrefix.toLowerCase())) {
      const normalized = text.slice(this.commandPrefix.length).trim()
      return {
        shouldProcess: normalized.length > 0,
        normalizedMessage: normalized,
        reason: 'prefix',
      }
    }

    if (this.mentionToken && text.toLowerCase().includes(this.mentionToken.toLowerCase())) {
      const normalized = text.replace(new RegExp(this.escapeRegExp(this.mentionToken), 'ig'), '').trim()
      return {
        shouldProcess: normalized.length > 0,
        normalizedMessage: normalized,
        reason: 'mention',
      }
    }

    return { shouldProcess: false, normalizedMessage: text, reason: 'ignored_group_message' }
  }

  async tryHandle(job: GroupChatJob): Promise<GroupCommandResult> {
    const text = (job.message || '').trim()
    if (!text.startsWith('/')) return { handled: false }

    if (text === '/reset') {
      return this.handleReset(job)
    }

    if (text === '/help') {
      return this.handleHelp()
    }

    if (text.startsWith('/build')) {
      return this.handleOpsCommand(job, 'build')
    }

    if (text.startsWith('/redeploy')) {
      return this.handleOpsCommand(job, 'redeploy')
    }

    if (text === '/ops-status') {
      return this.handleOpsStatus(job)
    }

    return { handled: false }
  }

  private handleHelp(): GroupCommandResult {
    const help = [
      'AgenTrade Bot Commands:',
      '/help - show this help message',
      '/model [name] - set Copilot CLI model for this group',
      '/plan [on|off] - toggle planning mode for Copilot CLI',
      '/copilot-status - show Copilot CLI session state',
      '/clear-commands - clear stored Copilot command hints',
      '/build <api|web|nlp|all|backend> - run docker build for selected service(s)',
      '/redeploy <api|web|nlp|all|backend> - restart selected service(s)',
      '/ops-status - show last build/redeploy result for this group',
      '/reset - clear this group session context and start fresh',
      '',
      `Group trigger rules:`,
      `- Mention token: ${this.mentionToken}`,
      `- Prefix trigger: ${this.commandPrefix} <question>`,
      '- Commands (/) are always processed.',
    ].join('\n')

    return { handled: true, reply: help }
  }

  private async handleReset(job: GroupChatJob): Promise<GroupCommandResult> {
    const current = await this.sessions.getOrCreate(job.groupId)
    const currentIds = this.sessions.buildMemoryIds(job.groupId, current.resetVersion)

    await this.memory.deleteSession(currentIds.userId, currentIds.sessionId)

    const updated = await this.sessions.reset(job.groupId)
    await this.memory.upsertGroupSession(job.groupId, updated.selectedModel, updated.resetVersion)

    return {
      handled: true,
      reply: `Session reset for group ${job.groupId}. Model remains ${updated.selectedModel}`,
    }
  }

  private async handleOpsStatus(job: GroupChatJob): Promise<GroupCommandResult> {
    const status = this.lastOpsStatusByGroup.get(job.groupId) || 'No operations have been executed for this group yet.'
    return { handled: true, reply: status }
  }

  private async handleOpsCommand(job: GroupChatJob, op: 'build' | 'redeploy'): Promise<GroupCommandResult> {
    const enabled = this.config.get<string>('CHAT_OPS_ENABLED', 'false') === 'true'
    if (!enabled) {
      return { handled: true, reply: 'Chat ops is disabled. Set CHAT_OPS_ENABLED=true to use /build and /redeploy.' }
    }

    const senderId = String(job.senderId || '')
    const allowedSenders = this.readAllowlist(this.config.get<string>('CHAT_OPS_ALLOWED_SENDERS', ''))
    const allowedGroups = this.readAllowlist(this.config.get<string>('CHAT_OPS_ALLOWED_GROUPS', ''))

    if (allowedSenders.length > 0 && !allowedSenders.includes(senderId)) {
      return { handled: true, reply: 'You are not allowed to run ops commands in this bot.' }
    }

    if (allowedGroups.length > 0 && !allowedGroups.includes(job.groupId)) {
      return { handled: true, reply: 'This group is not allowed to run ops commands.' }
    }

    if (this.opsRunningByGroup.get(job.groupId)) {
      return { handled: true, reply: 'Another ops command is already running for this group. Please wait.' }
    }

    const target = this.parseOpsTarget(job.message)
    if (target.ok === false) {
      return { handled: true, reply: target.error }
    }

    this.opsRunningByGroup.set(job.groupId, true)
    try {
      const command = this.buildOpsCommand(op, target.value)
      const result = await this.execShellCommand(command)
      const status = `${op.toUpperCase()} ${target.value.join(', ')} -> ${result.ok ? 'SUCCESS' : 'FAILED'}\n${result.output}`
      this.lastOpsStatusByGroup.set(job.groupId, status)
      return { handled: true, reply: status }
    } finally {
      this.opsRunningByGroup.delete(job.groupId)
    }
  }

  private parseOpsTarget(text: string): { ok: true; value: string[] } | { ok: false; error: string } {
    const tokens = text.split(/\s+/).filter(Boolean)
    const rawTarget = (tokens[1] || 'api').toLowerCase()
    const normalized = rawTarget === 'backend' ? 'api' : rawTarget

    const allowed = this.readAllowlist(this.config.get<string>('CHAT_OPS_ALLOWED_SERVICES', 'api,web,nlp'))
    const allowAll = allowed.includes('all')

    if (normalized === 'all') {
      const services = allowAll ? ['api', 'web', 'nlp'] : allowed.filter(s => s !== 'all')
      if (services.length === 0) {
        return { ok: false, error: 'No services configured in CHAT_OPS_ALLOWED_SERVICES.' }
      }
      return { ok: true, value: services }
    }

    if (!allowAll && !allowed.includes(normalized)) {
      return { ok: false, error: `Service '${normalized}' is not allowed. Allowed: ${allowed.join(', ')}` }
    }

    return { ok: true, value: [normalized] }
  }

  private buildOpsCommand(op: 'build' | 'redeploy', services: string[]): string {
    const dockerCommand = this.config.get<string>('CHAT_OPS_DOCKER_CMD', 'docker-compose')
    if (op === 'build') {
      return `${dockerCommand} build ${services.join(' ')}`
    }
    return `${dockerCommand} up -d ${services.join(' ')}`
  }

  private async execShellCommand(command: string): Promise<{ ok: boolean; output: string }> {
    const timeoutMs = Number(this.config.get<string>('CHAT_OPS_TIMEOUT_MS', '600000'))
    const cwd = this.config.get<string>('CHAT_OPS_WORKDIR', process.cwd())
    const maxOutputChars = Number(this.config.get<string>('CHAT_OPS_MAX_OUTPUT_CHARS', '2500'))

    return new Promise((resolve) => {
      const child = spawn(command, {
        shell: true,
        cwd,
        env: process.env,
      })

      let output = ''
      let settled = false

      const append = (chunk: string) => {
        output = `${output}${chunk}`
        if (output.length > maxOutputChars) {
          output = output.slice(-maxOutputChars)
        }
      }

      const done = (ok: boolean, extra?: string) => {
        if (settled) return
        settled = true
        if (extra) append(`\n${extra}`)
        resolve({ ok, output: output.trim() || '(no output)' })
      }

      const timer = setTimeout(() => {
        try {
          child.kill('SIGTERM')
        } catch {
          // no-op
        }
        done(false, `Timed out after ${timeoutMs}ms`)
      }, timeoutMs)

      child.stdout.on('data', (chunk: Buffer) => append(chunk.toString('utf8')))
      child.stderr.on('data', (chunk: Buffer) => append(chunk.toString('utf8')))

      child.on('error', (err) => {
        clearTimeout(timer)
        done(false, err.message)
      })

      child.on('close', (code) => {
        clearTimeout(timer)
        done(code === 0, `Exit code: ${code}`)
      })
    })
  }

  private readAllowlist(raw: string): string[] {
    return raw
      .split(',')
      .map(v => v.trim().toLowerCase())
      .filter(Boolean)
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
}
