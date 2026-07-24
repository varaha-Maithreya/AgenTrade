import { Injectable, Logger } from '@nestjs/common'
import * as fs from 'fs'
import * as path from 'path'

export interface LogEntry {
  timestamp: string
  agentId: string
  type: 'THOUGHT' | 'CONVERSATION' | 'TRADE' | 'ECONOMY' | 'SYSTEM'
  content: string
  metadata?: any
}

@Injectable()
export class AutomatonLedger {
  private readonly logger = new Logger(AutomatonLedger.name)
  private readonly logDir = path.join(process.cwd(), 'logs', 'automaton')

  constructor() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true })
    }
  }

  async record(entry: Omit<LogEntry, 'timestamp'>) {
    const fullEntry: LogEntry = {
      timestamp: new Date().toISOString(),
      ...entry
    }

    // Console logging
    const color = this.getColor(entry.type)
    console.log(`\x1b[36m[${fullEntry.timestamp}]\x1b[0m ${color}[${entry.type}]\x1b[0m \x1b[33m<${entry.agentId}>\x1b[0m: ${entry.content}`)
    if (entry.metadata) {
      console.log(`  \x1b[90m${JSON.stringify(entry.metadata)}\x1b[0m`)
    }

    // File logging (daily rotation)
    const dateStr = fullEntry.timestamp.split('T')[0]
    const logFile = path.join(this.logDir, `ledger-${dateStr}.jsonl`)

    fs.appendFileSync(logFile, JSON.stringify(fullEntry) + '\n')
  }

  private getColor(type: string): string {
    switch (type) {
      case 'THOUGHT': return '\x1b[35m' // Magenta
      case 'CONVERSATION': return '\x1b[32m' // Green
      case 'TRADE': return '\x1b[31m' // Red
      case 'ECONOMY': return '\x1b[33m' // Yellow
      case 'SYSTEM': return '\x1b[34m' // Blue
      default: return '\x1b[0m'
    }
  }
}
