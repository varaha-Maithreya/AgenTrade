import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { spawn } from 'child_process'
import * as pty from 'node-pty'
import { CopilotCliSessionManager } from './copilot-cli-session.manager'
import { ChatMessage } from './memory.service'

export interface CopilotCommandResult {
  handled: boolean
  reply?: string
}

export interface CopilotExecutionResult {
  ok: boolean
  response?: string
  error?: string
  mode?: 'pty' | 'spawn'
  timedOut?: boolean
  sessionRecycled?: boolean
}

type CliOk = { ok: true; text: string; error?: undefined; timedOut?: undefined }
type CliErr = { ok: false; error: string; timedOut?: boolean; text?: undefined }
type CliExec = CliOk | CliErr

@Injectable()
export class CopilotCliService implements OnModuleDestroy {
  private readonly logger = new Logger(CopilotCliService.name)
  private readonly runtimeSessions = new Map<string, RuntimeSession>()
  private readonly ptyEnabled: boolean
  private readonly idleTtlMs: number
  private readonly maxSessions: number
  private readonly readSilenceMs: number
  private readonly cleanupTimer: NodeJS.Timeout

  constructor(
    private readonly config: ConfigService,
    private readonly sessions: CopilotCliSessionManager,
  ) {
    this.ptyEnabled = this.config.get<string>('COPILOT_CLI_PTY_ENABLED', 'false') === 'true'
    this.idleTtlMs = Number(this.config.get<string>('COPILOT_CLI_PTY_IDLE_TTL_MS', '900000'))
    this.maxSessions = Number(this.config.get<string>('COPILOT_CLI_PTY_MAX_SESSIONS', '20'))
    this.readSilenceMs = Number(this.config.get<string>('COPILOT_CLI_PTY_READ_SILENCE_MS', '1200'))
    this.cleanupTimer = setInterval(() => this.cleanupIdleSessions(), 60_000)
  }

  async tryHandleCommand(groupId: string, message: string): Promise<CopilotCommandResult> {
    const text = this.normalizeCommandMessage(message)
    if (!text.startsWith('/')) return { handled: false }

    if (text.startsWith('/model')) {
      const parts = text.split(/\s+/).filter(Boolean)
      if (parts.length === 1) {
        const current = await this.sessions.getOrCreate(groupId)
        return { handled: true, reply: `Copilot model is ${current.model}` }
      }

      const model = parts[1]
      const updated = await this.sessions.setModel(groupId, model)
      return { handled: true, reply: `Copilot model set to ${updated.model}` }
    }

    if (text.startsWith('/plan')) {
      const parts = text.split(/\s+/).filter(Boolean)
      const modeToken = (parts[1] || 'on').toLowerCase()
      const enabled = modeToken !== 'off' && modeToken !== 'false' && modeToken !== '0'
      const updated = await this.sessions.setPlanMode(groupId, enabled)
      return {
        handled: true,
        reply: `Plan mode ${updated.planMode ? 'enabled' : 'disabled'} for this group.`,
      }
    }

    if (text === '/clear-commands') {
      await this.sessions.clearCommandHints(groupId)
      return { handled: true, reply: 'Cleared Copilot command hints for this group.' }
    }

    if (text === '/copilot-status') {
      const state = await this.sessions.getOrCreate(groupId)
      const hasRuntime = this.runtimeSessions.has(groupId)
      return {
        handled: true,
        reply: `Copilot status -> model: ${state.model}, planMode: ${state.planMode ? 'on' : 'off'}, commandHints: ${state.commandHints.length}, runtime: ${hasRuntime ? 'active' : 'cold'}`,
      }
    }

    // Unknown slash commands pass through to Copilot CLI directly.
    return { handled: false }
  }

  async run(groupId: string, message: string, history: ChatMessage[]): Promise<CopilotExecutionResult> {
    const enabled = this.config.get<string>('COPILOT_CLI_ENABLED', 'false') === 'true'
    if (!enabled) {
      return { ok: false, error: 'COPILOT_CLI_ENABLED is false' }
    }

    const state = await this.sessions.getOrCreate(groupId)
    const normalized = this.normalizeCommandMessage(message)
    const passRawSlash = normalized.startsWith('/')
    const prompt = passRawSlash
      ? normalized
      : this.buildPrompt(normalized, history, state.model, state.planMode, state.commandHints)

    if (this.ptyEnabled) {
      const ptyResult = await this.executeViaPty(groupId, prompt, state.model)
      if (ptyResult.ok) {
        return { ...ptyResult, mode: 'pty' }
      }

      this.logger.warn(`Copilot PTY execution failed for ${groupId}: ${!ptyResult.ok ? ptyResult.error : 'unknown'}`)
      const spawnFallback = await this.executeCopilotSpawn(prompt, state.model)
      if (spawnFallback.ok) {
        return { ok: true, response: spawnFallback.text, mode: 'spawn', sessionRecycled: true }
      }

      return {
        ok: false,
        error: !spawnFallback.ok ? spawnFallback.error : 'unknown',
        mode: 'spawn',
        timedOut: (!ptyResult.ok ? ptyResult.timedOut : false) || (!spawnFallback.ok ? spawnFallback.timedOut : false),
      }
    }

    const output = await this.executeCopilotSpawn(prompt, state.model)
    if (!output.ok) {
      const error = output.error || 'unknown error'
      this.logger.warn(`Copilot CLI spawn failed for ${groupId}: ${error}`)
      return { ok: false, error, mode: 'spawn', timedOut: output.timedOut }
    }

    return { ok: true, response: output.text, mode: 'spawn' }
  }

  async resetSession(groupId: string): Promise<void> {
    await this.sessions.reset(groupId)
    this.destroyRuntimeSession(groupId)
  }

  onModuleDestroy() {
    clearInterval(this.cleanupTimer)
    for (const groupId of this.runtimeSessions.keys()) {
      this.destroyRuntimeSession(groupId)
    }
  }

  private buildPrompt(message: string, history: ChatMessage[], model: string, planMode: boolean, commandHints: string[]): string {
    const recent = history.slice(-12).map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n')
    const hints = commandHints.length > 0 ? `Copilot command hints: ${commandHints.join(' | ')}` : 'No command hints.'
    const planning = planMode ? 'Provide a concise numbered plan before the answer.' : 'Answer directly unless planning is requested.'

    return [
      `Model preference: ${model}`,
      planning,
      hints,
      'Conversation context:',
      recent || '(none)',
      '',
      'New user message:',
      message,
    ].join('\n')
  }

  private normalizeCommandMessage(message: string): string {
    const trimmed = message.trim()
    if (trimmed.toLowerCase().startsWith('@agentrade ')) {
      return trimmed.slice('@agentrade'.length).trim()
    }
    return trimmed
  }

  private async executeViaPty(groupId: string, prompt: string, model: string): Promise<CliExec> {
    try {
      const session = await this.getOrCreateRuntimeSession(groupId, model)
      const timeoutMs = Number(this.config.get<string>('COPILOT_CLI_TIMEOUT_MS', '45000'))

      const text = await this.enqueueRuntimeRequest(session, prompt, timeoutMs)
      return { ok: true, text }
    } catch (err: any) {
      const message = err?.message || String(err)
      const timedOut = message.includes('timeout')
      this.destroyRuntimeSession(groupId)
      return { ok: false, error: message, timedOut }
    }
  }

  private async getOrCreateRuntimeSession(groupId: string, model: string): Promise<RuntimeSession> {
    const existing = this.runtimeSessions.get(groupId)
    if (existing && !existing.closed) {
      existing.lastUsedAt = Date.now()
      return existing
    }

    if (this.runtimeSessions.size >= this.maxSessions) {
      this.evictLeastRecentlyUsedSession()
    }

    const command = this.config.get<string>('COPILOT_CLI_COMMAND', 'copilot')
    const args = this.buildCliArgs(model)
    const cwd = this.config.get<string>('COPILOT_CLI_WORKDIR', process.cwd())

    const proc = pty.spawn(command, args, {
      name: 'xterm-color',
      cols: 120,
      rows: 40,
      cwd,
      env: process.env as Record<string, string>,
    })

    const session: RuntimeSession = {
      groupId,
      model,
      proc,
      closed: false,
      lastUsedAt: Date.now(),
      chain: Promise.resolve(),
    }

    proc.onExit(({ exitCode }) => {
      session.closed = true
      this.logger.warn(`Copilot PTY session exited for ${groupId} with code ${exitCode}`)
    })

    this.runtimeSessions.set(groupId, session)
    return session
  }

  private enqueueRuntimeRequest(session: RuntimeSession, prompt: string, timeoutMs: number): Promise<string> {
    const request = () => this.sendAndCollect(session, prompt, timeoutMs)
    const next = session.chain.then(request, request)
    session.chain = next.then(() => undefined, () => undefined)
    return next
  }

  private sendAndCollect(session: RuntimeSession, prompt: string, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      if (session.closed) {
        reject(new Error('PTY session is closed'))
        return
      }

      session.lastUsedAt = Date.now()
      let buffer = ''
      let silenceTimer: NodeJS.Timeout | null = null

      const dataListener = session.proc.onData((chunk: string) => {
        buffer += chunk
        if (silenceTimer) clearTimeout(silenceTimer)
        silenceTimer = setTimeout(() => finishSuccess(), this.readSilenceMs)
      })

      const finishSuccess = () => {
        cleanup()
        const output = buffer.trim()
        resolve(output.length > 0 ? output : '[No output from Copilot CLI]')
      }

      const finishError = (error: string) => {
        cleanup()
        reject(new Error(error))
      }

      const hardTimer = setTimeout(() => {
        finishError(`timeout after ${timeoutMs}ms`)
      }, timeoutMs)

      const cleanup = () => {
        clearTimeout(hardTimer)
        if (silenceTimer) clearTimeout(silenceTimer)
        dataListener.dispose()
      }

      try {
        session.proc.write(prompt)
        session.proc.write('\r')
      } catch (err: any) {
        finishError(err.message)
      }
    })
  }

  private destroyRuntimeSession(groupId: string) {
    const session = this.runtimeSessions.get(groupId)
    if (!session) return
    try {
      session.proc.kill()
    } catch {
      // no-op
    }
    session.closed = true
    this.runtimeSessions.delete(groupId)
  }

  private cleanupIdleSessions() {
    const now = Date.now()
    for (const [groupId, session] of this.runtimeSessions.entries()) {
      if (session.closed || now - session.lastUsedAt > this.idleTtlMs) {
        this.destroyRuntimeSession(groupId)
      }
    }
  }

  private evictLeastRecentlyUsedSession() {
    const lru = [...this.runtimeSessions.values()].sort((a, b) => a.lastUsedAt - b.lastUsedAt)[0]
    if (lru) {
      this.destroyRuntimeSession(lru.groupId)
    }
  }

  private buildCliArgs(model: string): string[] {
    const rawArgs = this.config.get<string>('COPILOT_CLI_ARGS', '')
    const args = rawArgs.trim() ? rawArgs.split(/\s+/) : []

    if (this.config.get<string>('COPILOT_CLI_PASS_MODEL_ARG', 'true') === 'true') {
      args.push('--model', model)
    }

    return args
  }

  private async executeCopilotSpawn(prompt: string, model: string): Promise<CliExec> {
    const command = this.config.get<string>('COPILOT_CLI_COMMAND', 'copilot')
    const args = this.buildCliArgs(model)

    const timeoutMs = Number(this.config.get<string>('COPILOT_CLI_TIMEOUT_MS', '45000'))

    return new Promise((resolve) => {
      const child = spawn(command, args, {
        shell: true,
        stdio: 'pipe',
        env: process.env,
      })

      let stdout = ''
      let stderr = ''
      let settled = false

      const finalize = (result: CliExec) => {
        if (settled) return
        settled = true
        resolve(result)
      }

      const timer = setTimeout(() => {
        try {
          child.kill('SIGTERM')
        } catch {
          // no-op
        }
        finalize({ ok: false, error: `timeout after ${timeoutMs}ms`, timedOut: true })
      }, timeoutMs)

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8')
      })

      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8')
      })

      child.on('error', (err) => {
        clearTimeout(timer)
        finalize({ ok: false, error: err.message })
      })

      child.on('close', (code) => {
        clearTimeout(timer)

        const combined = `${stdout}\n${stderr}`.trim()
        if (code === 0 && combined.length > 0) {
          finalize({ ok: true, text: combined })
          return
        }

        if (combined.length > 0) {
          finalize({ ok: false, error: combined.slice(-500) })
          return
        }

        finalize({ ok: false, error: `exit code ${code}` })
      })

      try {
        child.stdin.write(prompt)
        child.stdin.write('\n')
        child.stdin.end()
      } catch (err: any) {
        clearTimeout(timer)
        finalize({ ok: false, error: err.message })
      }
    })
  }
}

interface RuntimeSession {
  groupId: string
  model: string
  proc: pty.IPty
  closed: boolean
  lastUsedAt: number
  chain: Promise<void>
}
