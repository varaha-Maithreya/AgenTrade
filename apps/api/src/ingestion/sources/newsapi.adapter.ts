import axios, { AxiosError } from 'axios'
import { Logger } from '@nestjs/common'
import { reportIngestionError } from '../../common/logging/ingestion-error.report'

const logger = new Logger('NewsAPIAdapter')

export interface RawArticle {
  title: string
  summary: string
  url: string
  sourceName: string
  publishedAt: Date
  fetchedFrom: string
}

export async function fetchFromNewsAPI(
  apiKey: string,
  tickers: string[],
): Promise<RawArticle[]> {
  if (!apiKey) {
    logger.warn('NewsAPI key not configured — skipping')
    return []
  }

  const hour      = new Date().getHours()
  const minute    = new Date().getMinutes()
  const cycleNum  = Math.floor((hour * 60 + minute) / 30)

  const batchSize  = 10
  const startIndex = (cycleNum * batchSize) % tickers.length
  const batch      = [
    ...tickers.slice(startIndex, startIndex + batchSize),
    ...tickers.slice(0, Math.max(0, startIndex + batchSize - tickers.length)),
  ]

  const query      = batch.join(' OR ')
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString().replace('.000Z', 'Z')

  const maxRetries = 3
  let lastError: any

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await axios.get('https://newsapi.org/v2/everything', {
        params: {
          q:        query,
          language: 'en',
          sortBy:   'publishedAt',
          pageSize: 20,
          from:     oneHourAgo,
          apiKey,
        },
        timeout: 15000,
      })

      if (response.data.status !== 'ok') {
        throw new Error(`NewsAPI error: ${response.data.message}`)
      }

      const articles: RawArticle[] = []
      for (const item of response.data.articles || []) {
        if (!item.title || item.title === '[Removed]') continue
        articles.push({
          title:       item.title.slice(0, 500),
          summary:     (item.description || '').slice(0, 1000),
          url:         item.url || '',
          sourceName:  item.source?.name || 'NewsAPI',
          publishedAt: new Date(item.publishedAt),
          fetchedFrom: 'newsapi',
        })
      }

      logger.log(`NewsAPI: ${articles.length} articles fetched (tickers ${startIndex}-${startIndex + batchSize})`)
      return articles

    } catch (err: any) {
      lastError = err
      const isRateLimit = (err as AxiosError)?.response?.status === 429
      
      if (isRateLimit) {
        logger.warn('NewsAPI rate limit reached (429) — skipping retry')
        break
      }

      if (attempt < maxRetries) {
        const delay = 1000 * Math.pow(2, attempt - 1)
        logger.warn(`NewsAPI attempt ${attempt} failed, retrying in ${delay}ms: ${err.message}`)
        await new Promise(r => setTimeout(r, delay))
      }
    }
  }

  reportIngestionError({
    source: 'NewsAPIAdapter',
    operation: 'fetchFromNewsAPI',
    error: lastError?.message || 'Unknown error after retries',
    stack: lastError?.stack,
    metadata: { tickers: batch }
  })

  return []
}