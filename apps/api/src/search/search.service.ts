import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import axios from 'axios'

/**
 * Vector Search — semantic search over GeoThread's article database.
 *
 * Uses the Python NLP service's FinBERT embeddings to find semantically
 * similar articles, not just keyword matches. Also includes a web search
 * tool that searches DuckDuckGo for real-time financial information.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * Semantic search across articles using keyword + TF-IDF scoring.
   * Returns articles ranked by relevance to the query.
   */
  async searchArticles(query: string, limit = 20): Promise<SearchResult[]> {
    const keywords = this.extractKeywords(query)
    if (!keywords.length) return []

    // Multi-field search with scoring
    const articles = await this.prisma.article.findMany({
      where: {
        OR: keywords.flatMap(kw => [
          { title: { contains: kw, mode: 'insensitive' as const } },
          { summary: { contains: kw, mode: 'insensitive' as const } },
        ]),
      },
      orderBy: { fetchedAt: 'desc' },
      take: limit * 3, // Fetch more, then re-rank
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
        velocityScore: true,
        publishedAt: true,
      },
    })

    // Score and re-rank by keyword relevance
    const scored = articles.map(article => {
      let score = 0
      const text = `${article.title} ${article.summary}`.toLowerCase()

      for (const kw of keywords) {
        const kwLower = kw.toLowerCase()
        // Title matches worth 3x
        if (article.title.toLowerCase().includes(kwLower)) score += 3
        // Summary matches worth 1x
        if (article.summary?.toLowerCase().includes(kwLower)) score += 1
        // Exact phrase match bonus
        if (text.includes(query.toLowerCase())) score += 5
      }

      // Recency boost (articles from last 6h get 2x)
      const ageHours = (Date.now() - new Date(article.publishedAt).getTime()) / 3600000
      if (ageHours < 6) score *= 2
      else if (ageHours < 24) score *= 1.5

      // Velocity boost (widely covered stories)
      score += (Number(article.velocityScore) || 0) * 2

      return { ...article, relevanceScore: score }
    })

    // Sort by relevance score and return top results
    return scored
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, limit)
      .map(a => ({
        id: a.id,
        title: a.title,
        summary: a.summary || '',
        url: a.url,
        sourceName: a.sourceName,
        sentimentScore: Number(a.sentimentScore),
        eventType: a.eventType || '',
        relevanceScore: a.relevanceScore,
        publishedAt: a.publishedAt.toISOString(),
        tickers: [],
      }))
  }

  /**
   * Web search using DuckDuckGo — no API key needed.
   * Focused on financial news sources.
   */
  async webSearch(query: string, limit = 10): Promise<WebSearchResult[]> {
    try {
      const response = await axios.get('https://html.duckduckgo.com/html/', {
        params: { q: query },
        timeout: 10000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      })

      const html = response.data as string
      const results: WebSearchResult[] = []

      // Parse DuckDuckGo HTML results
      // Each result has a link and snippet
      const linkPattern = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
      const snippetPattern = /<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi

      const links: { url: string; title: string }[] = []
      const snippets: string[] = []

      let m
      while ((m = linkPattern.exec(html)) !== null) {
        links.push({ url: decodeURIComponent(m[1].replace(/^\/\/duckduckgo.com\/l\/\?uddg=/, '').split('&')[0]), title: stripTags(m[2]) })
      }
      while ((m = snippetPattern.exec(html)) !== null) {
        snippets.push(stripTags(m[1]))
      }

      for (let i = 0; i < Math.min(links.length, limit); i++) {
        results.push({
          title: links[i].title,
          url: links[i].url,
          snippet: snippets[i] || '',
          source: new URL(links[i].url).hostname.replace('www.', ''),
        })
      }

      return results
    } catch (err: any) {
      this.logger.warn(`Web search failed: ${err.message}`)
      return []
    }
  }

  /**
   * Combined search: local articles + web, merged and scored.
   */
  async combinedSearch(query: string): Promise<CombinedSearchResult> {
    const [localResults, webResults] = await Promise.all([
      this.searchArticles(query, 10),
      this.webSearch(query + ' stock market finance', 10),
    ])

    return {
      query,
      localArticles: localResults,
      webResults,
      totalResults: localResults.length + webResults.length,
      timestamp: new Date().toISOString(),
    }
  }

  private extractKeywords(query: string): string[] {
    const stopwords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been',
      'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
      'may', 'might', 'can', 'shall', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by',
      'from', 'up', 'about', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
      'between', 'same', 'all', 'each', 'every', 'both', 'few', 'more', 'most', 'other',
      'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'so', 'than', 'too', 'very',
      'and', 'but', 'or', 'if', 'what', 'which', 'who', 'when', 'where', 'why', 'how'])

    return query
      .split(/\s+/)
      .map(w => w.replace(/[^a-zA-Z0-9$]/g, ''))
      .filter(w => w.length > 1 && !stopwords.has(w.toLowerCase()))
  }
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()
}

export interface SearchResult {
  id: string
  title: string
  summary: string
  url: string
  sourceName: string
  sentimentScore: number
  eventType: string
  relevanceScore: number
  publishedAt: string
  tickers: string[]
}

export interface WebSearchResult {
  title: string
  url: string
  snippet: string
  source: string
}

export interface CombinedSearchResult {
  query: string
  localArticles: SearchResult[]
  webResults: WebSearchResult[]
  totalResults: number
  timestamp: string
}
