import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'

export interface ArticleSummaryResult {
  articleId: string
  summary: string
  keyPoints: string[]
  sentiment: 'positive' | 'negative' | 'neutral' | null
  impact: 'high' | 'medium' | 'low' | null
  model: string
  generatedAt: Date
}

@Injectable()
export class SummarizationService {
  private readonly logger = new Logger(SummarizationService.name)
  private readonly summaryPromptTemplate: string

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
  ) {
    this.summaryPromptTemplate =
      'Summarize the following financial news article in 2-3 sentences, focusing on the key market impact and actionable insights:\n\n{article}'
  }

  async summarizeArticle(articleId: string): Promise<string> {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
    })

    if (!article) {
      throw new Error(`Article not found: ${articleId}`)
    }

    const existing = await this.prisma.articleSummary.findUnique({
      where: { articleId },
    })

    if (existing) {
      this.logger.log(`Returning cached summary for article ${articleId}`)
      return existing.summary
    }

    const articleText = `${article.title}\n\n${article.summary || ''}`

    const prompt = this.summaryPromptTemplate.replace('{article}', articleText)

    let llmResponse: string
    try {
      llmResponse = await this.gemini.generate(prompt, { temperature: 0.3, maxTokens: 500 })
    } catch (err: any) {
      this.logger.error(`Summarization failed for article ${articleId}: ${err.message}`)
      throw new Error('Summarization service unavailable. Set GEMINI_API_KEY.')
    }

    const summary = this.extractSummary(llmResponse)
    const keyPoints = this.extractKeyPoints(llmResponse)
    const sentiment = this.extractSentiment(llmResponse)
    const impact = this.extractImpact(llmResponse)

    await this.prisma.articleSummary.create({
      data: {
        articleId,
        summary,
        keyPoints: JSON.stringify(keyPoints),
        sentiment,
        impact,
        model: 'gemini-2.0-flash',
      },
    })

    this.logger.log(`Generated summary for article ${articleId}`)
    return summary
  }

  async summarizeBatch(articleIds: string[]): Promise<Map<string, string>> {
    const results = new Map<string, string>()
    const concurrency = 3
    const batches: string[][] = []

    for (let i = 0; i < articleIds.length; i += concurrency) {
      batches.push(articleIds.slice(i, i + concurrency))
    }

    for (const batch of batches) {
      const batchResults = await Promise.allSettled(
        batch.map(async (id) => {
          try {
            const summary = await this.summarizeArticle(id)
            return { id, summary }
          } catch (err: any) {
            this.logger.error(`Failed to summarize article ${id}: ${err.message}`)
            return { id, summary: null, error: err.message }
          }
        }),
      )

      for (const result of batchResults) {
        if (result.status === 'fulfilled' && result.value.summary) {
          results.set(result.value.id, result.value.summary)
        }
      }
    }

    this.logger.log(`Batch summarization complete: ${results.size}/${articleIds.length} articles summarized`)
    return results
  }

  async generateDigest(date: Date): Promise<string> {
    const startOfDay = new Date(date)
    startOfDay.setHours(0, 0, 0, 0)

    const endOfDay = new Date(date)
    endOfDay.setHours(23, 59, 59, 999)

    const articles = await this.prisma.article.findMany({
      where: {
        fetchedAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
        eventSeverity: {
          in: ['medium', 'high', 'critical'],
        },
      },
      orderBy: {
        velocityScore: 'desc',
      },
      take: 50,
    })

    if (articles.length === 0) {
      return `No significant market events found for ${date.toISOString().split('T')[0]}.`
    }

    this.logger.log(`Generating digest for ${articles.length} significant articles on ${date.toISOString().split('T')[0]}`)

    const articlesText = articles
      .map((a) => `- ${a.title}: ${a.summary || 'No summary available'}`)
      .join('\n')

    const digestPrompt = `You are a senior market strategist. Based on the following list of significant financial news articles from ${date.toISOString().split('T')[0]}, create a comprehensive daily market digest.

Structure the digest as follows:
1. **Market Overview** (2-3 sentences on the overall market tone)
2. **Key Themes** (bullet points of the 3-5 dominant themes)
3. **Notable Movers** (specific companies/sectors mentioned)
4. **Forward Look** (what to watch for next)

Articles:
${articlesText}

Keep the digest concise and actionable. Focus on what matters for traders and investors.`

    let digest: string
    try {
      digest = await this.gemini.generate(digestPrompt, { temperature: 0.3, maxTokens: 1000 })
    } catch (err: any) {
      this.logger.error(`Failed to generate digest: ${err.message}`)
      throw new Error('Digest generation unavailable. Set GEMINI_API_KEY.')
    }

    return digest
  }

  @Cron('*/30 * * * *')
  async scheduledSummarization() {
    this.logger.log('Starting scheduled summarization...')

    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)

    const articlesWithoutSummary = await this.prisma.article.findMany({
      where: {
        fetchedAt: {
          lte: fiveMinutesAgo,
        },
        summary: {
          not: null,
        },
        articleSummary: null,
      },
      take: 20,
      orderBy: {
        fetchedAt: 'asc',
      },
    })

    if (articlesWithoutSummary.length === 0) {
      this.logger.log('No new articles to summarize')
      return
    }

    this.logger.log(`Found ${articlesWithoutSummary.length} articles to summarize`)

    const articleIds = articlesWithoutSummary.map((a) => a.id)
    await this.summarizeBatch(articleIds)

    this.logger.log('Scheduled summarization complete')
  }

  async getArticleSummary(articleId: string): Promise<ArticleSummaryResult | null> {
    const existing = await this.prisma.articleSummary.findUnique({
      where: { articleId },
    })

    if (!existing) {
      return null
    }

    return {
      articleId: existing.articleId,
      summary: existing.summary,
      keyPoints: JSON.parse(existing.keyPoints),
      sentiment: existing.sentiment as ArticleSummaryResult['sentiment'],
      impact: existing.impact as ArticleSummaryResult['impact'],
      model: existing.model,
      generatedAt: existing.generatedAt,
    }
  }

  private extractSummary(response: string): string {
    const lines = response.trim().split('\n')
    const summaryLines: string[] = []

    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed.length === 0) continue
      if (trimmed.startsWith('**Key') || trimmed.startsWith('**Impact') || trimmed.startsWith('**Sentiment')) break
      if (trimmed.startsWith('-') || trimmed.startsWith('*') || trimmed.startsWith('**')) continue
      summaryLines.push(trimmed)
    }

    return summaryLines.join(' ').slice(0, 1000) || response.slice(0, 500)
  }

  private extractKeyPoints(response: string): string[] {
    const keyPoints: string[] = []
    const lines = response.trim().split('\n')

    let inKeyPoints = false
    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed.startsWith('**Key') || trimmed.includes('key points')) {
        inKeyPoints = true
        continue
      }
      if (inKeyPoints && (trimmed.startsWith('-') || trimmed.startsWith('*') || trimmed.startsWith('**'))) {
        const point = trimmed.replace(/^[-*]\s*/, '').replace(/\*\*/g, '').trim()
        if (point) keyPoints.push(point)
      }
      if (inKeyPoints && trimmed.length === 0) {
        inKeyPoints = false
      }
    }

    if (keyPoints.length === 0) {
      const sentences = response
        .replace(/\n/g, ' ')
        .split(/(?<=[.!?])\s+/)
        .filter((s) => s.trim().length > 10)
        .slice(0, 3)
      return sentences.map((s) => s.trim())
    }

    return keyPoints.slice(0, 5)
  }

  private extractSentiment(response: string): 'positive' | 'negative' | 'neutral' | null {
    const lower = response.toLowerCase()

    if (lower.includes('sentiment: positive') || lower.includes('sentiment is positive') || lower.includes('bullish')) {
      return 'positive'
    }
    if (lower.includes('sentiment: negative') || lower.includes('sentiment is negative') || lower.includes('bearish')) {
      return 'negative'
    }
    if (lower.includes('sentiment: neutral') || lower.includes('sentiment is neutral')) {
      return 'neutral'
    }

    return null
  }

  private extractImpact(response: string): 'high' | 'medium' | 'low' | null {
    const lower = response.toLowerCase()

    if (lower.includes('impact: high') || lower.includes('high impact') || lower.includes('significant market impact')) {
      return 'high'
    }
    if (lower.includes('impact: low') || lower.includes('low impact') || lower.includes('minimal impact')) {
      return 'low'
    }
    if (lower.includes('impact: medium') || lower.includes('medium impact') || lower.includes('moderate impact')) {
      return 'medium'
    }

    return null
  }
}
