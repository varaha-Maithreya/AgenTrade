import axios from 'axios'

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
    console.warn('NewsAPI key not configured — skipping')
    return []
  }

  // NewsAPI free tier: 100 requests/day, 30 min intervals = 48 calls/day
  // We can afford 2 queries per cycle — rotate which tickers we search
  // Each call covers 10 tickers, so 2 calls = 20 tickers per cycle
  // Over 11 cycles (5.5 hours) we cover all 165 tickers at least once

  const hour      = new Date().getHours()
  const minute    = new Date().getMinutes()
  const cycleNum  = Math.floor((hour * 60 + minute) / 30) // which 30-min window

  // Rotate: cycle 0 fetches tickers 0-9, cycle 1 fetches 10-19, etc.
  const batchSize  = 10
  const startIndex = (cycleNum * batchSize) % tickers.length
  const batch      = [
    ...tickers.slice(startIndex, startIndex + batchSize),
    // wrap around if we hit the end
    ...tickers.slice(0, Math.max(0, startIndex + batchSize - tickers.length)),
  ]

  const query      = batch.join(' OR ')
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000)
    .toISOString().replace('.000Z', 'Z')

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
      timeout: 10000,
    })

    if (response.data.status !== 'ok') {
      console.error('NewsAPI error:', response.data.message)
      return []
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

    console.log(`NewsAPI: ${articles.length} articles fetched (tickers ${startIndex}-${startIndex + batchSize})`)
    return articles

  } catch (err: any) {
    console.error('NewsAPI fetch failed:', err.message)
    return []
  }
}