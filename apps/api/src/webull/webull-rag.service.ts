import { Injectable, Logger } from '@nestjs/common'
import * as fs from 'fs'
import * as path from 'path'

export interface DocHit {
  file: string
  score: number
  excerpt: string
}

@Injectable()
export class WebullRagService {
  private readonly logger = new Logger(WebullRagService.name)
  private readonly docsPath = path.join(process.cwd(), 'rag', 'webull')

  search(query: string, maxResults = 5): { query: string; docsPath: string; hits: DocHit[] } {
    const q = query.trim().toLowerCase()
    if (!q) {
      return { query, docsPath: this.docsPath, hits: [] }
    }

    if (!fs.existsSync(this.docsPath)) {
      this.logger.warn(`Webull RAG docs path not found: ${this.docsPath}`)
      return { query, docsPath: this.docsPath, hits: [] }
    }

    const files = fs.readdirSync(this.docsPath).filter(f => f.endsWith('.md') || f.endsWith('.txt'))
    const tokens = q.split(/\s+/).filter(Boolean)

    const hits: DocHit[] = []
    for (const file of files) {
      const fullPath = path.join(this.docsPath, file)
      const content = fs.readFileSync(fullPath, 'utf8')
      const lower = content.toLowerCase()

      let score = 0
      for (const t of tokens) {
        if (!t) continue
        const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')
        const matches = lower.match(re)
        score += matches ? matches.length : 0
      }

      if (score > 0) {
        const first = lower.indexOf(tokens[0])
        const idx = first >= 0 ? first : 0
        const start = Math.max(0, idx - 120)
        const end = Math.min(content.length, idx + 420)
        const excerpt = content.slice(start, end).replace(/\s+/g, ' ').trim()
        hits.push({ file, score, excerpt })
      }
    }

    hits.sort((a, b) => b.score - a.score)
    return { query, docsPath: this.docsPath, hits: hits.slice(0, maxResults) }
  }
}
