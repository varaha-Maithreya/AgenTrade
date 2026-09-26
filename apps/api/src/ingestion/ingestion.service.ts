import { Injectable, Logger } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { ConfigService } from '@nestjs/config'
import { createHash } from 'crypto'
import { PrismaService } from '../prisma/prisma.service'
import { fetchFromNewsAPI, RawArticle } from './sources/newsapi.adapter'
import { fetchFromFMP } from './sources/finnhub.adapter'
import { fetchFromFinnhubNews } from './sources/finnhub-news.adapter'
import { fetchFromPolygonNews } from './sources/polygon-news.adapter'
import { fetchFromAlphaVantageNews } from './sources/alphavantage-news.adapter'
import { fetchFromRSS } from './sources/rss.adapter'
import { fetchFromGoogleFinance } from './sources/google-finance.adapter'
import { REDIS_KEYS } from '../common/redis-keys'
import Redis from 'ioredis'

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name)
  private redis: Redis

  private readonly analysisQueue: Queue;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    @InjectQueue('analysis') analysisQueue: Queue,
  ) {
    const redisUrl = this.config.get<string>('REDIS_URL') || 'redis://localhost:6379'
    this.redis = new Redis(redisUrl)
    // Without a listener ioredis prints an unhandled-error stack on every reconnect attempt
    let lastRedisError = ''
    this.redis.on('error', (err: Error) => {
      if (err.message !== lastRedisError) this.logger.warn(`Redis error: ${err.message}`)
      lastRedisError = err.message
    })
    this.redis.on('ready', () => { lastRedisError = '' })
    this.analysisQueue = analysisQueue
  }

  async runIngestionCycle(): Promise<void> {
    const log = await this.prisma.ingestionLog.create({
      data: { source: 'all', status: 'running' },
    })

    try {
      // Get all tickers — both default companies AND watchlist
      const [companies, watchlistCompanies] = await Promise.all([
        this.prisma.company.findMany({
          where: { isActive: true },
          select: { ticker: true },
        }),
        this.prisma.watchlistCompany.findMany({
          where: { isActive: true },
          select: { ticker: true },
        }),
      ])

      // Combine and deduplicate tickers
      const allTickers = [
        ...new Set([
          ...companies.map(c => c.ticker),
          ...watchlistCompanies.map(c => c.ticker),
        ]),
      ]

      this.logger.log(`Fetching news for ${allTickers.length} tickers (${companies.length} default + ${watchlistCompanies.length} watchlist)`)

      // Fetch primary key-backed + feed sources first; Google Finance is fallback only.
      const [newsApiArticles, fmpArticles, finnhubNewsArticles, polygonArticles, alphaVantageArticles, rssArticles] = await Promise.all([
        fetchFromNewsAPI(this.config.get<string>('NEWSAPI_KEY') || '', allTickers),
        fetchFromFMP(this.config.get('FMP_KEY'), allTickers),
        fetchFromFinnhubNews(this.config.get<string>('FINNHUB_KEY') || '', allTickers),
        fetchFromPolygonNews(this.config.get<string>('POLYGON_KEY') || '', allTickers),
        fetchFromAlphaVantageNews(this.config.get<string>('ALPHAVANTAGE_KEY') || '', allTickers),
        fetchFromRSS(allTickers),
      ])

      const primaryArticles = [
        ...newsApiArticles,
        ...fmpArticles,
        ...finnhubNewsArticles,
        ...polygonArticles,
        ...alphaVantageArticles,
        ...rssArticles,
      ]

      const minPrimaryArticles = Number.parseInt(this.config.get<string>('MIN_PRIMARY_NEWS') || '40', 10)
      const googleFallbackEnabled = (this.config.get<string>('GOOGLE_FINANCE_FALLBACK_ENABLED') || 'true').toLowerCase() !== 'false'
      const useGoogleFallback = googleFallbackEnabled && primaryArticles.length < minPrimaryArticles

      const googleArticles = useGoogleFallback ? await fetchFromGoogleFinance(allTickers) : []
      if (useGoogleFallback) {
        this.logger.warn(`Google Finance fallback enabled (primary articles=${primaryArticles.length}, threshold=${minPrimaryArticles})`)
      }

      const allArticles = [...primaryArticles, ...googleArticles]
      let newCount = 0
      let dupCount = 0

      for (const article of allArticles) {
        const isNew = await this.processArticle(article)
        if (isNew) newCount++
        else dupCount++
      }

      await this.prisma.ingestionLog.update({
        where: { id: log.id },
        data: {
          status:        'success',
          completedAt:   new Date(),
          articlesFound: allArticles.length,
          articlesNew:   newCount,
        },
      })

      this.logger.log(`Ingestion done — ${newCount} new, ${dupCount} duplicates`)

    } catch (err) {
      this.logger.error('Ingestion failed:', err)
      await this.prisma.ingestionLog.update({
        where: { id: log.id },
        data: { status: 'failed', completedAt: new Date(), errorMessage: err instanceof Error ? err.message : String(err)},
      })
    }
  }

  private async processArticle(article: RawArticle): Promise<boolean> {
    // Create unique fingerprint — use URL as primary key (most reliable),
    // fall back to title+source+time when URL is missing/unstable.
    const hash = createHash('sha256')
      .update(article.url || article.title.toLowerCase().trim())
      .update(article.sourceName.toLowerCase())
      .update(article.publishedAt.toISOString().slice(0, 16)) // minute-precision
      .digest('hex')

    // Check Redis — seen before?
    const seen = await this.redis.get(REDIS_KEYS.dedup(hash))
    if (seen) return false

    // Mark as seen for 24 hours
    await this.redis.setex(REDIS_KEYS.dedup(hash), 86400, '1')

    // Track velocity — how many sources covered this story?
    const titleHash = createHash('sha256')
      .update(article.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80))
      .digest('hex')
      .slice(0, 16)

    const velocity = await this.redis.incr(REDIS_KEYS.velocity(titleHash))
    await this.redis.expire(REDIS_KEYS.velocity(titleHash), 7200)
    const velocityScore = Math.min(velocity / 10, 1.0)

    // Save to database
    const saved = await this.prisma.article.create({
      data: {
        title:        article.title,
        summary:      article.summary,
        url:          article.url,
        sourceName:   article.sourceName,
        publishedAt:  article.publishedAt,
        fetchedFrom:  article.fetchedFrom,
        contentHash:  hash,
        velocityCount: Number(velocity),
        velocityScore,
        isProcessed:  false,
      },
    })

    // Queue for AI analysis
    await this.analysisQueue.add('analyze-article', {
      articleId: saved.id,
      title:     saved.title,
      summary:   saved.summary || '',
    })

    return true
  }
}