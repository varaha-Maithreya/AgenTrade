import axios from 'axios'
import { Logger } from '@nestjs/common'
import { RawArticle } from './newsapi.adapter'

const logger = new Logger('FinnhubNewsAdapter')

interface FinnhubNewsItem {
  headline?: string
  summary?: string
  url?: string
  source?: string
  datetime?: number
}

export async function fetchFromFinnhubNews(apiKey: string, tickers: string[]): Promise<RawArticle[]> {
  if (!apiKey) {
    logger.warn('FINNHUB_KEY not configured — skipping')
    return []
  }

  const from = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  const to = new Date().toISOString().split('T')[0]

  const selectedTickers = tickers.slice(0, 20)
  const articles: RawArticle[] = []
  const seenUrls = new Set<string>()

  for (const ticker of selectedTickers) {
    try {
      const { data } = await axios.get<FinnhubNewsItem[]>('https://finnhub.io/api/v1/company-news', {
        params: {
          symbol: ticker,
          from,
          to,
          token: apiKey,
        },
        timeout: 12000,
      })

      for (const item of data ?? []) {
        const title = item.headline?.trim()
        const url = item.url?.trim() ?? ''
        if (!title || !url || seenUrls.has(url)) continue
        seenUrls.add(url)

        articles.push({
          title: title.slice(0, 500),
          summary: (item.summary ?? '').slice(0, 1000),
          url,
          sourceName: item.source ?? 'Finnhub',
          publishedAt: item.datetime ? new Date(item.datetime * 1000) : new Date(),
          fetchedFrom: 'finnhub_news',
        })
      }

      await new Promise((resolve) => setTimeout(resolve, 250))
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logger.warn(`Finnhub news failed for ${ticker}: ${message}`)
    }
  }

  logger.log(`Finnhub news: ${articles.length} articles fetched`)
  return articles
}
