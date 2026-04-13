import axios from 'axios'
import { Logger } from '@nestjs/common'
import { RawArticle } from './newsapi.adapter'

const logger = new Logger('FMPAdapter')

export async function fetchFromFMP(
  apiKey: string,
  tickers: string[],
): Promise<RawArticle[]> {
  if (!apiKey) {
    logger.warn('FMP key not configured — skipping')
    return []
  }

  const articles: RawArticle[] = []

  // FMP allows 300 req/min — fetch news for all tickers in batches of 50
  // Split into groups and fetch each group
  const batches = []
  for (let i = 0; i < tickers.length; i += 50) {
    batches.push(tickers.slice(i, i + 50))
  }

  for (const batch of batches) {
    try {
      const { data } = await axios.get(
        'https://financialmodelingprep.com/stable/news/stock',
        {
          params: {
            symbols: batch.join(','),
            limit:   50,
            apikey:  apiKey,
          },
          timeout: 10000,
        }
      )

      // FMP returns { value: [...] } or directly an array depending on endpoint version
      const items: any[] = Array.isArray(data) ? data : (data?.value || [])
      for (const item of items) {
        if (!item.title) continue
        articles.push({
          title:       item.title.slice(0, 500),
          summary:     (item.text || item.content || '').slice(0, 1000),
          url:         item.url || '',
          sourceName:  item.site || item.source || 'FMP News',
          publishedAt: new Date(item.publishedDate || item.date),
          fetchedFrom: 'fmp',
        })
      }

      await new Promise(r => setTimeout(r, 300))

    } catch (err: any) {
      logger.error(`FMP news batch failed: ${err.message}`)
    }
  }

  logger.log(`FMP News: ${articles.length} articles fetched across ${batches.length} batches`)
  return articles
}