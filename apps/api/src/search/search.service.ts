import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { EmbeddingService } from './embedding.service'
import { GeminiService } from '../llm/gemini.service'
import axios from 'axios'

export interface SearchResult {
  id: string
  title: string
  summary: string
  url: string
  sourceName: string
  sentiment: number | null
  eventType: string | null
  relevanceScore: number
  publishedAt: string
  tickers: string[]
}

export interface CombinedSearchResult {
  query: string
  localArticles: SearchResult[]
  webResults: any[]
  answer?: string
}

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name)
  private isAvailable = true

  constructor(
    private prisma: PrismaService,
    private embeddingService: EmbeddingService,
    private gemini: GeminiService,
  ) {}

  async onModuleInit() {
    this.isAvailable = await this.embeddingService.checkAvailability()
  }

  /**
   * Hybrid Search — BM25 + Semantic re-ranking.
   */
  async searchArticles(query: string, limit = 20, ticker?: string): Promise<SearchResult[]> {
    try {
      const [keywordResults, semanticResults] = await Promise.all([
        this.keywordSearch(query, limit * 2, ticker),
        this.semanticSearch(query, limit * 2, ticker)
      ])

      const mergedMap = new Map<string, SearchResult & { hybridScore: number }>()

      // RRF (Reciprocal Rank Fusion)
      keywordResults.forEach((res, i) => {
        const score = 1 / (i + 60)
        mergedMap.set(res.id, { ...res, hybridScore: score })
      })

      semanticResults.forEach((res, i) => {
        const score = 1 / (i + 60)
        const existing = mergedMap.get(res.id)
        if (existing) {
          existing.hybridScore += score
        } else {
          mergedMap.set(res.id, { ...res, hybridScore: score })
        }
      })

      return Array.from(mergedMap.values())
        .sort((a, b) => b.hybridScore - a.hybridScore)
        .slice(0, limit)
    } catch (err: any) {
      this.logger.error(`Search failed: ${err.message}`)
      return this.keywordSearch(query, limit, ticker)
    }
  }

  private async semanticSearch(query: string, limit: number, ticker?: string): Promise<SearchResult[]> {
    if (!this.isAvailable) return []
    const vector = await this.embeddingService.generateEmbedding(query)
    if (!vector.length) return []

    const vectorStr = `[${vector.join(',')}]`
    
    let rawResults: any[]
    if (ticker) {
      rawResults = await this.prisma.$queryRawUnsafe(`
        SELECT 
          a.id, a.title, a.summary, a.url, a."sourceName", 
          a."sentimentScore", a."eventType", a."publishedAt",
          1 - (e.embedding <=> $1::vector) as similarity
        FROM "ArticleEmbedding" e
        JOIN "Article" a ON a.id = e."articleId"
        JOIN "_ArticleToCompany" ac ON ac."A" = a.id
        JOIN "Company" c ON c.id = ac."B"
        WHERE c.ticker = $2
        ORDER BY similarity DESC
        LIMIT $3
      `, vectorStr, ticker.toUpperCase(), limit)
    } else {
      rawResults = await this.prisma.$queryRawUnsafe(`
        SELECT 
          a.id, a.title, a.summary, a.url, a."sourceName", 
          a."sentimentScore", a."eventType", a."publishedAt",
          1 - (e.embedding <=> $1::vector) as similarity
        FROM "ArticleEmbedding" e
        JOIN "Article" a ON a.id = e."articleId"
        ORDER BY similarity DESC
        LIMIT $2
      `, vectorStr, limit)
    }

    return rawResults.map(r => ({
      id: r.id,
      title: r.title,
      summary: r.summary || '',
      url: r.url,
      sourceName: r.sourceName,
      sentiment: Number(r.sentimentScore),
      eventType: r.eventType,
      relevanceScore: Number(r.similarity),
      publishedAt: r.publishedAt.toISOString(),
      tickers: [],
    }))
  }

  private async keywordSearch(query: string, limit: number, ticker?: string): Promise<SearchResult[]> {
    const keywords = this.extractKeywords(query)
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
      take: limit,
      select: {
        id: true,
        title: true,
        summary: true,
        url: true,
        sourceName: true,
        sentimentScore: true,
        eventType: true,
        publishedAt: true,
      },
    })

    return articles.map(a => ({
      id: a.id,
      title: a.title,
      summary: a.summary || '',
      url: a.url,
      sourceName: a.sourceName,
      sentiment: Number(a.sentimentScore),
      eventType: a.eventType,
      relevanceScore: 0,
      publishedAt: a.publishedAt.toISOString(),
      tickers: [],
    }))
  }

  /**
   * RAG Query — Context-aware synthesis.
   */
  async query(query: string, ticker?: string): Promise<CombinedSearchResult> {
    this.logger.log(`Executing RAG query: ${query}`)
    
    const [local, web] = await Promise.all([
      this.searchArticles(query, 5, ticker),
      this.webSearch(query + (ticker ? ` ${ticker} stock` : ' stock market'), 5)
    ])

    const context = [
      ...local.map(a => `[INTERNAL] ${a.title}: ${a.summary}`),
      ...web.map(w => `[WEB] ${w.title}: ${w.snippet}`)
    ].join('\n\n')

    const prompt = `You are a professional equity researcher. Answer the user query based ONLY on the provided context. 
If the context is insufficient, state that clearly. Use institutional tone.

QUERY: ${query}

CONTEXT:
${context}

Provide a concise synthesis (2-3 paragraphs) with key takeaways and risks.`

    let answer = ''
    try {
      answer = await this.gemini.generate(prompt)
    } catch (err) {
      this.logger.error(`RAG Synthesis failed: ${err.message}`)
      answer = 'Failed to synthesize answer from intelligence data.'
    }

    return {
      query,
      localArticles: local,
      webResults: web,
      answer
    }
  }

  /**
   * Web Search — via DuckDuckGo.
   */
  async webSearch(query: string, limit = 10): Promise<any[]> {
    try {
      const response = await axios.get('https://html.duckduckgo.com/html/', {
        params: { q: query },
        timeout: 10000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      })

      const html = response.data as string
      const results: any[] = []
      const linkPattern = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
      const snippetPattern = /<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi

      const links: any[] = []
      const snippets: string[] = []

      let m
      while ((m = linkPattern.exec(html)) !== null) {
        links.push({ 
          url: decodeURIComponent(m[1].replace(/^\/\/duckduckgo.com\/l\/\?uddg=/, '').split('&')[0]), 
          title: m[2].replace(/<[^>]+>/g, '').trim() 
        })
      }
      while ((m = snippetPattern.exec(html)) !== null) {
        snippets.push(m[1].replace(/<[^>]+>/g, '').trim())
      }

      for (let i = 0; i < Math.min(links.length, limit); i++) {
        let source = ''
        try { source = new URL(links[i].url).hostname.replace('www.', '') } catch { source = links[i].url }
        results.push({
          title: links[i].title,
          url: links[i].url,
          snippet: snippets[i] || '',
          source,
        })
      }
      return results
    } catch (err) {
      return []
    }
  }

  private extractKeywords(query: string): string[] {
    return query.split(/\s+/).filter(q => q.length > 2).map(q => q.replace(/[^a-zA-Z0-9]/g, ''))
  }
}
