import { Injectable, LoggerService as NestLoggerService, Optional, Scope } from '@nestjs/common'

export interface LogEntry {
  timestamp: string
  level: string
  service: string
  message: string
  context?: string
  duration?: number
  requestId?: string
  [key: string]: unknown
}

@Injectable({ scope: Scope.TRANSIENT })
export class StructuredLogger implements NestLoggerService {
  private context?: string
  private requestId?: string
  private startTime?: number
  private logLevel: number
  private logFile?: string
  private fs?: typeof import('fs')

  private static readonly LEVELS = {
    error: 0,
    warn: 1,
    info: 2,
    debug: 3,
    verbose: 4,
  }

  constructor(@Optional() context?: string) {
    this.context = context
    this.requestId = undefined
    this.logLevel = this.resolveLogLevel()
    this.logFile = process.env.LOG_FILE

    if (this.logFile) {
      import('fs').then((fs) => {
        this.fs = fs.default
      })
    }
  }

  private resolveLogLevel(): number {
    const envLevel = (process.env.LOG_LEVEL || 'info').toLowerCase()
    return StructuredLogger.LEVELS[envLevel as keyof typeof StructuredLogger.LEVELS] ?? 2
  }

  setRequestId(requestId: string): void {
    this.requestId = requestId
  }

  startTimer(): void {
    this.startTime = Date.now()
  }

  getDuration(): number | undefined {
    if (this.startTime) {
      return Date.now() - this.startTime
    }
    return undefined
  }

  private shouldLog(level: string): boolean {
    return (StructuredLogger.LEVELS[level as keyof typeof StructuredLogger.LEVELS] ?? 2) <= this.logLevel
  }

  private formatEntry(level: string, message: string, meta?: Record<string, unknown>): LogEntry {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service: 'geothread-api',
      message,
    }

    if (this.context) entry.context = this.context
    if (this.requestId) entry.requestId = this.requestId
    const duration = this.getDuration()
    if (duration !== undefined) entry.duration = duration

    if (meta) {
      Object.assign(entry, meta)
    }

    return entry
  }

  private writeToFile(entry: LogEntry): void {
    if (!this.fs || !this.logFile) return

    try {
      const line = JSON.stringify(entry) + '\n'
      this.fs.appendFileSync(this.logFile, line)
    } catch {
      // Silently fail if file write fails
    }
  }

  private output(level: string, entry: LogEntry): void {
    const logFn = this.getLogFn(level)
    logFn(JSON.stringify(entry))
    this.writeToFile(entry)
  }

  private getLogFn(level: string): (msg: string) => void {
    switch (level) {
      case 'error':
        return (msg) => process.stderr.write(msg + '\n')
      case 'warn':
        return (msg) => process.stderr.write(msg + '\n')
      case 'debug':
        return (msg) => process.stdout.write(msg + '\n')
      case 'verbose':
        return (msg) => process.stdout.write(msg + '\n')
      default:
        return (msg) => process.stdout.write(msg + '\n')
    }
  }

  error(message: string, meta?: Record<string, unknown>): void {
    if (!this.shouldLog('error')) return
    const entry = this.formatEntry('error', message, meta)
    this.output('error', entry)
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    if (!this.shouldLog('warn')) return
    const entry = this.formatEntry('warn', message, meta)
    this.output('warn', entry)
  }

  log(message: string, meta?: Record<string, unknown>): void {
    if (!this.shouldLog('info')) return
    const entry = this.formatEntry('info', message, meta)
    this.output('info', entry)
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    if (!this.shouldLog('debug')) return
    const entry = this.formatEntry('debug', message, meta)
    this.output('debug', entry)
  }

  verbose(message: string, meta?: Record<string, unknown>): void {
    if (!this.shouldLog('verbose')) return
    const entry = this.formatEntry('verbose', message, meta)
    this.output('verbose', entry)
  }
}
