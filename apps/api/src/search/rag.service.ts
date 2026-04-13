import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'
import { EmbeddingService } from './embedding.service'

export interface SearchResult {
  id: string
  title: string
  summary: string
  url: string
  sourceName: string
  sentiment: number | null
  sentimentLabel: string | null
  eventType: string | null
  eventSeverity: string | null
  relevanceScore: number
  semanticScore: number
  keywordScore: number
  publishedAt: string
  tickers: string[]
  searchType: 'semantic' | 'hybrid' | 'keyword'
}

@Injectable()
export class RagService implements OnModuleInit {
  private readonly logger = new Logger(RagService.name)
  private readonly batchSize = 10
  private readonly defaultLimit = 10
  private geminiAvailable = true

  constructor(
    private prisma: PrismaService,
    private embeddingService: EmbeddingService,
  ) {}

  async onModuleInit() {
    this.geminiAvailable = await this.embeddingService.checkAvailability()
    this.logger.log(`Gemini embedding service available: ${this.geminiAvailable}`)
  }

  async semanticSearch(query: string, limit = this.defaultLimit, ticker?: string): Promise<SearchResult[]> {
    if (!this.geminiAvailable) {
      this.logger.warn('Gemini unavailable, falling back to keyword search')
      return this.keywordSearchFallback(query, limit, ticker, 'semantic')
    }

    try {
      const queryEmbedding = await this.embeddingService.generateEmbedding(query)
      if (!queryEmbedding.length) {
        return this.keywordSearchFallback(query, limit, ticker, 'semantic')
      }

      const allEmbeddings = await this.prisma.articleEmbedding.findMany({
        include: {
          article: {
            select: {
              id: true,
              title: true,
              summary: true,
              url: true,
              sourceName: true,
              sentimentScore: true,
              sentimentLabel: true,
              eventType: true,
              eventSeverity: true,
              publishedAt: true,
              companies: { select: { ticker: true } },
            },
          },
        },
      })

      let filteredEmbeddings = allEmbeddings
      if (ticker) {
        filteredEmbeddings = allEmbeddings.filter(e =>
          e.article.companies.some(c => c.ticker === ticker.toUpperCase()),
        )
      }

      if (!filteredEmbeddings.length) {
        return this.keywordSearchFallback(query, limit, ticker, 'semantic')
      }

      const scored = filteredEmbeddings.map(e => {
        const storedEmbedding = JSON.parse(e.embedding) as number[]
        const semanticScore = this.cosineSimilarity(queryEmbedding, storedEmbedding)

        const ageHours = (Date.now() - new Date(e.article.publishedAt).getTime()) / 3600000
        const recencyBoost = ageHours < 6 ? 1.3 : ageHours < 24 ? 1.15 : 1.0

        const finalScore = semanticScore * recencyBoost

        return {
          id: e.article.id,
          title: e.article.title,
          summary: e.article.summary || '',
          url: e.article.url,
          sourceName: e.article.sourceName,
          sentiment: e.article.sentimentScore,
          sentimentLabel: e.article.sentimentLabel,
          eventType: e.article.eventType,
          eventSeverity: e.article.eventSeverity,
          relevanceScore: finalScore,
          semanticScore,
          keywordScore: 0,
          publishedAt: e.article.publishedAt.toISOString(),
          tickers: e.article.companies.map(c => c.ticker),
          searchType: 'semantic' as const,
        }
      })

      const results = scored
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, limit)

      await this.logSearchQuery(query, results.length, results.map(r => r.id), 'semantic', ticker)

      return results
    } catch (err: any) {
      this.logger.error(`Semantic search failed: ${err.message}`)
      return this.keywordSearchFallback(query, limit, ticker, 'semantic')
    }
  }

  async hybridSearch(query: string, limit = this.defaultLimit, ticker?: string): Promise<SearchResult[]> {
    if (!this.geminiAvailable) {
      this.logger.warn('Gemini unavailable, falling back to keyword search')
      return this.keywordSearchFallback(query, limit, ticker, 'hybrid')
    }

    try {
      const queryEmbedding = await this.embeddingService.generateEmbedding(query)
      if (!queryEmbedding.length) {
        return this.keywordSearchFallback(query, limit, ticker, 'hybrid')
      }

      const keywords = this.extractKeywords(query)
      const allEmbeddings = await this.prisma.articleEmbedding.findMany({
        include: {
          article: {
            select: {
              id: true,
              title: true,
              summary: true,
              url: true,
              sourceName: true,
              sentimentScore: true,
              sentimentLabel: true,
              eventType: true,
              eventSeverity: true,
              publishedAt: true,
              companies: { select: { ticker: true } },
            },
          },
        },
      })

      let filteredEmbeddings = allEmbeddings
      if (ticker) {
        filteredEmbeddings = allEmbeddings.filter(e =>
          e.article.companies.some(c => c.ticker === ticker.toUpperCase()),
        )
      }

      if (!filteredEmbeddings.length) {
        return this.keywordSearchFallback(query, limit, ticker, 'hybrid')
      }

      const textForKeyword = filteredEmbeddings.map(e =>
        `${e.article.title} ${e.article.summary || ''}`,
      )

      const keywordScores = this.computeTfidfScores(keywords, textForKeyword)

      const scored = filteredEmbeddings.map((e, idx) => {
        const storedEmbedding = JSON.parse(e.embedding) as number[]
        const semanticScore = this.cosineSimilarity(queryEmbedding, storedEmbedding)
        const kwScore = keywordScores[idx]

        const hybridScore = 0.7 * semanticScore + 0.3 * kwScore

        const ageHours = (Date.now() - new Date(e.article.publishedAt).getTime()) / 3600000
        const recencyBoost = ageHours < 6 ? 1.2 : ageHours < 24 ? 1.1 : 1.0

        const finalScore = hybridScore * recencyBoost

        return {
          id: e.article.id,
          title: e.article.title,
          summary: e.article.summary || '',
          url: e.article.url,
          sourceName: e.article.sourceName,
          sentiment: e.article.sentimentScore,
          sentimentLabel: e.article.sentimentLabel,
          eventType: e.article.eventType,
          eventSeverity: e.article.eventSeverity,
          relevanceScore: finalScore,
          semanticScore,
          keywordScore: kwScore,
          publishedAt: e.article.publishedAt.toISOString(),
          tickers: e.article.companies.map(c => c.ticker),
          searchType: 'hybrid' as const,
        }
      })

      const results = scored
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, limit)

      await this.logSearchQuery(query, results.length, results.map(r => r.id), 'hybrid', ticker)

      return results
    } catch (err: any) {
      this.logger.error(`Hybrid search failed: ${err.message}`)
      return this.keywordSearchFallback(query, limit, ticker, 'hybrid')
    }
  }

  async findSimilarArticles(articleId: string, limit = this.defaultLimit): Promise<SearchResult[]> {
    const sourceEmbedding = await this.prisma.articleEmbedding.findUnique({
      where: { articleId },
      include: {
        article: {
          select: {
            id: true,
            title: true,
            summary: true,
            url: true,
            sourceName: true,
            sentimentScore: true,
            sentimentLabel: true,
            eventType: true,
            eventSeverity: true,
            publishedAt: true,
            companies: { select: { ticker: true } },
          },
        },
      },
    })

    if (!sourceEmbedding) {
      this.logger.warn(`No embedding found for article ${articleId}`)
      return []
    }

    const sourceVector = JSON.parse(sourceEmbedding.embedding) as number[]

    const allEmbeddings = await this.prisma.articleEmbedding.findMany({
      where: { articleId: { not: articleId } },
      include: {
        article: {
          select: {
            id: true,
            title: true,
            summary: true,
            url: true,
            sourceName: true,
            sentimentScore: true,
            sentimentLabel: true,
            eventType: true,
            eventSeverity: true,
            publishedAt: true,
            companies: { select: { ticker: true } },
          },
        },
      },
    })

    const scored = allEmbeddings.map(e => {
      const storedEmbedding = JSON.parse(e.embedding) as number[]
      const semanticScore = this.cosineSimilarity(sourceVector, storedEmbedding)

      return {
        id: e.article.id,
        title: e.article.title,
        summary: e.article.summary || '',
        url: e.article.url,
        sourceName: e.article.sourceName,
        sentiment: e.article.sentimentScore,
        sentimentLabel: e.article.sentimentLabel,
        eventType: e.article.eventType,
        eventSeverity: e.article.eventSeverity,
        relevanceScore: semanticScore,
        semanticScore,
        keywordScore: 0,
        publishedAt: e.article.publishedAt.toISOString(),
        tickers: e.article.companies.map(c => c.ticker),
        searchType: 'semantic' as const,
      }
    })

    return scored
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, limit)
  }

  async indexPendingArticles(): Promise<number> {
    const articlesWithoutEmbeddings = await this.prisma.article.findMany({
      where: {
        embeddings: { is: null },
      },
      take: this.batchSize,
      select: {
        id: true,
        title: true,
        summary: true,
      },
    })

    if (!articlesWithoutEmbeddings.length) {
      return 0
    }

    this.logger.log(`Indexing ${articlesWithoutEmbeddings.length} pending articles`)

    const texts = articlesWithoutEmbeddings.map(a =>
      `${a.title} ${a.summary || ''}`,
    )

    const embeddings = await this.embeddingService.generateBatchEmbeddings(texts)

    let indexedCount = 0
    for (let i = 0; i < articlesWithoutEmbeddings.length; i++) {
      const embedding = embeddings[i]
      if (!embedding.length) continue

      try {
        await this.prisma.articleEmbedding.create({
          data: {
            articleId: articlesWithoutEmbeddings[i].id,
            embedding: JSON.stringify(embedding),
            model: this.embeddingService['embeddingModel'] || 'nomic-embed-text',
          },
        })
        indexedCount++
      } catch (err: any) {
        this.logger.error(`Failed to store embedding for article ${articlesWithoutEmbeddings[i].id}: ${err.message}`)
      }
    }

    this.logger.log(`Successfully indexed ${indexedCount}/${articlesWithoutEmbeddings.length} articles`)
    return indexedCount
  }

  async indexArticle(articleId: string): Promise<boolean> {
    const existing = await this.prisma.articleEmbedding.findUnique({
      where: { articleId },
    })

    if (existing) {
      this.logger.log(`Article ${articleId} already has embedding, skipping`)
      return false
    }

    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { title: true, summary: true },
    })

    if (!article) {
      this.logger.warn(`Article ${articleId} not found`)
      return false
    }

    const text = `${article.title} ${article.summary || ''}`
    const embedding = await this.embeddingService.generateEmbedding(text)

    if (!embedding.length) {
      this.logger.warn(`Failed to generate embedding for article ${articleId}`)
      return false
    }

    await this.prisma.articleEmbedding.create({
      data: {
        articleId,
        embedding: JSON.stringify(embedding),
        model: this.embeddingService['embeddingModel'] || 'nomic-embed-text',
      },
    })

    this.logger.log(`Indexed article ${articleId}`)
    return true
  }

  @Cron('0 */15 * * * *')
  async handleCronIndexing() {
    if (!this.geminiAvailable) {
      this.geminiAvailable = await this.embeddingService.checkAvailability()
      if (!this.geminiAvailable) return
    }

    try {
      const indexed = await this.indexPendingArticles()
      if (indexed > 0) {
        this.logger.log(`Cron: indexed ${indexed} articles`)
      }
    } catch (err: any) {
      this.logger.error(`Cron indexing failed: ${err.message}`)
    }
  }

  cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0

    let dotProduct = 0
    let normA = 0
    let normB = 0

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i]
      normA += a[i] * a[i]
      normB += b[i] * b[i]
    }

    const denominator = Math.sqrt(normA) * Math.sqrt(normB)
    if (denominator === 0) return 0

    return dotProduct / denominator
  }

  private computeTfidfScores(keywords: string[], documents: string[]): number[] {
    if (!keywords.length || !documents.length) return documents.map(() => 0)

    const docCount = documents.length
    const docLower = documents.map(d => d.toLowerCase())

    const idf = keywords.map(kw => {
      const kwLower = kw.toLowerCase()
      const docsWithKw = docLower.filter(d => d.includes(kwLower)).length
      return Math.log((docCount + 1) / (docsWithKw + 1)) + 1
    })

    return docLower.map(doc => {
      let score = 0
      for (let i = 0; i < keywords.length; i++) {
        const kwLower = keywords[i].toLowerCase()
        const matches = doc.split(kwLower).length - 1
        if (matches > 0) {
          const tf = matches / doc.split(' ').length
          score += tf * idf[i]
        }
      }
      return score
    })
  }

  private extractKeywords(query: string): string[] {
    const stopwords = new Set([
      'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been',
      'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
      'may', 'might', 'can', 'shall', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by',
      'from', 'up', 'about', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
      'between', 'same', 'all', 'each', 'every', 'both', 'few', 'more', 'most', 'other',
      'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'so', 'than', 'too', 'very',
      'and', 'but', 'or', 'if', 'what', 'which', 'who', 'when', 'where', 'why', 'how',
    ])

    return query
      .split(/\s+/)
      .map(w => w.replace(/[^a-zA-Z0-9$]/g, ''))
      .filter(w => w.length > 1 && !stopwords.has(w.toLowerCase()))
  }

  private async keywordSearchFallback(
    query: string,
    limit: number,
    ticker: string | undefined,
    searchType: 'semantic' | 'hybrid',
  ): Promise<SearchResult[]> {
    const keywords = this.extractKeywords(query)
    if (!keywords.length) return []

    const where: any = {
      OR: keywords.flatMap(kw => [
        { title: { contains: kw, mode: 'insensitive' as const } },
        { summary: { contains: kw, mode: 'insensitive' as const } },
      ]),
    }

    if (ticker) {
      where.companies = { some: { ticker: ticker.toUpperCase() } }
    }

    const articles = await this.prisma.article.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      take: limit * 3,
      select: {
        id: true,
        title: true,
        summary: true,
        url: true,
        sourceName: true,
        sentimentScore: true,
        sentimentLabel: true,
        eventType: true,
        eventSeverity: true,
        publishedAt: true,
        companies: { select: { ticker: true } },
      },
    })

    const scored = articles.map(article => {
      let score = 0
      const text = `${article.title} ${article.summary}`.toLowerCase()

      for (const kw of keywords) {
        const kwLower = kw.toLowerCase()
        if (article.title.toLowerCase().includes(kwLower)) score += 3
        if (article.summary?.toLowerCase().includes(kwLower)) score += 1
        if (text.includes(query.toLowerCase())) score += 5
      }

      const ageHours = (Date.now() - new Date(article.publishedAt).getTime()) / 3600000
      if (ageHours < 6) score *= 2
      else if (ageHours < 24) score *= 1.5

      return {
        id: article.id,
        title: article.title,
        summary: article.summary || '',
        url: article.url,
        sourceName: article.sourceName,
        sentiment: article.sentimentScore,
        sentimentLabel: article.sentimentLabel,
        eventType: article.eventType,
        eventSeverity: article.eventSeverity,
        relevanceScore: score,
        semanticScore: 0,
        keywordScore: score,
        publishedAt: article.publishedAt.toISOString(),
        tickers: article.companies.map(c => c.ticker),
        searchType,
      }
    })

    const results = scored
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, limit)

    await this.logSearchQuery(query, results.length, results.map(r => r.id), 'keyword', ticker)

    return results
  }

  private async logSearchQuery(
    query: string,
    resultsCount: number,
    resultIds: string[],
    searchType: string,
    ticker?: string,
  ) {
    try {
      await this.prisma.searchQuery.create({
        data: {
          query,
          resultsCount,
          results: JSON.stringify(resultIds),
          searchType,
          ticker,
        },
      })
    } catch (err: any) {
      this.logger.error(`Failed to log search query: ${err.message}`)
    }
  }
}
