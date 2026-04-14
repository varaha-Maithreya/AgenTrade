import axios from 'axios'
import { Logger } from '@nestjs/common'
import { RawArticle } from './newsapi.adapter'

const logger = new Logger('AlphaVantageNewsAdapter')

interface AlphaVantageNewsItem {
  title?: string
  summary?: string
  url?: string
  source?: string
  time_published?: string
}

interface AlphaVantageNewsResponse {
  feed?: AlphaVantageNewsItem[]
}

function toAlphaTime(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${year}${month}${day}T${hours}${minutes}`
}

function parseAlphaPublished(value?: string): Date {
  if (!value || value.length < 13) return new Date()
  const year = value.slice(0, 4)
  const month = value.slice(4, 6)
  const day = value.slice(6, 8)
  const hour = value.slice(9, 11)
  const minute = value.slice(11, 13)
  return new Date(`${year}-${month}-${day}T${hour}:${minute}:00Z`)
}

export async function fetchFromAlphaVantageNews(apiKey: string, tickers: string[]): Promise<RawArticle[]> {
  if (!apiKey) {
    logger.warn('ALPHAVANTAGE_KEY not configured — skipping')
    return []
  }

  const articles: RawArticle[] = []
  const since = toAlphaTime(new Date(Date.now() - 24 * 60 * 60 * 1000))
  const tickerChunk = tickers.slice(0, 10).join(',')

  try {
    const { data } = await axios.get<AlphaVantageNewsResponse>('https://www.alphavantage.co/query', {
      params: {
        function: 'NEWS_SENTIMENT',
        tickers: tickerChunk,
        time_from: since,
        limit: 50,
        apikey: apiKey,
      },
      timeout: 15000,
    })

    const seenUrls = new Set<string>()
    for (const item of data.feed ?? []) {
      const title = item.title?.trim()
      const url = item.url?.trim() ?? ''
      if (!title || !url || seenUrls.has(url)) continue
      seenUrls.add(url)

      articles.push({
        title: title.slice(0, 500),
        summary: (item.summary ?? '').slice(0, 1000),
        url,
        sourceName: item.source ?? 'Alpha Vantage',
        publishedAt: parseAlphaPublished(item.time_published),
        fetchedFrom: 'alphavantage_news',
      })
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    logger.warn(`Alpha Vantage news failed: ${message}`)
  }

  logger.log(`Alpha Vantage news: ${articles.length} articles fetched`)
  return articles
}
