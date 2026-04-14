import axios from 'axios'
import { Logger } from '@nestjs/common'
import { RawArticle } from './newsapi.adapter'

const logger = new Logger('PolygonNewsAdapter')

interface PolygonPublisher {
  name?: string
}

interface PolygonNewsResult {
  title?: string
  description?: string
  article_url?: string
  published_utc?: string
  publisher?: PolygonPublisher
}

interface PolygonNewsResponse {
  results?: PolygonNewsResult[]
}

export async function fetchFromPolygonNews(apiKey: string, tickers: string[]): Promise<RawArticle[]> {
  if (!apiKey) {
    logger.warn('POLYGON_KEY not configured — skipping')
    return []
  }

  const start = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const end = new Date().toISOString()

  const selectedTickers = tickers.slice(0, 15)
  const articles: RawArticle[] = []
  const seenUrls = new Set<string>()

  for (const ticker of selectedTickers) {
    try {
      const { data } = await axios.get<PolygonNewsResponse>('https://api.polygon.io/v2/reference/news', {
        params: {
          ticker,
          'published_utc.gte': start,
          'published_utc.lte': end,
          order: 'desc',
          sort: 'published_utc',
          limit: 30,
          apiKey,
        },
        timeout: 12000,
      })

      for (const item of data.results ?? []) {
        const title = item.title?.trim()
        const url = item.article_url?.trim() ?? ''
        if (!title || !url || seenUrls.has(url)) continue
        seenUrls.add(url)

        articles.push({
          title: title.slice(0, 500),
          summary: (item.description ?? '').slice(0, 1000),
          url,
          sourceName: item.publisher?.name ?? 'Polygon',
          publishedAt: item.published_utc ? new Date(item.published_utc) : new Date(),
          fetchedFrom: 'polygon_news',
        })
      }

      await new Promise((resolve) => setTimeout(resolve, 500))
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logger.warn(`Polygon news failed for ${ticker}: ${message}`)
    }
  }

  logger.log(`Polygon news: ${articles.length} articles fetched`)
  return articles
}
