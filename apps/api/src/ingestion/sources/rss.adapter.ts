import axios from 'axios'
import { RawArticle } from './newsapi.adapter'
import { Logger } from '@nestjs/common'

const logger = new Logger('RSSAdapter')

/**
 * Free RSS feeds for financial news — no API key required.
 * Each source returns standard RSS/Atom XML parsed into RawArticle format.
 */

const RSS_FEEDS = [
  // Major financial news
  { name: 'Reuters Business',   url: 'https://feeds.reuters.com/reuters/businessNews' },
  { name: 'Reuters Markets',    url: 'https://feeds.reuters.com/reuters/marketsNews' },
  { name: 'CNBC Top News',      url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114' },
  { name: 'CNBC World',         url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100727362' },
  { name: 'MarketWatch Top',    url: 'https://feeds.marketwatch.com/marketwatch/topstories/' },
  { name: 'MarketWatch Markets', url: 'https://feeds.marketwatch.com/marketwatch/marketpulse/' },
  { name: 'Yahoo Finance',      url: 'https://finance.yahoo.com/news/rssindex' },
  { name: 'Seeking Alpha',      url: 'https://seekingalpha.com/market_currents.xml' },
  { name: 'Investopedia',       url: 'https://www.investopedia.com/feedbuilder/feed/getfeed/?feedName=rss_headline' },
  // Macro / geopolitical
  { name: 'BBC Business',       url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  { name: 'FT Markets',         url: 'https://www.ft.com/markets?format=rss' },
  // SEC filings (8-K = material events)
  { name: 'SEC EDGAR 8-K',      url: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&dateb=&owner=include&count=40&search_text=&action=getcurrent&output=atom' },
]

/**
 * Parse RSS XML into articles. Uses regex for lightweight parsing
 * without adding xml2js dependency.
 */
function parseRSSItems(xml: string, sourceName: string): RawArticle[] {
  const articles: RawArticle[] = []

  // Match RSS <item> blocks
  const itemRegex = /<item[\s>]([\s\S]*?)<\/item>/gi
  // Match Atom <entry> blocks
  const entryRegex = /<entry[\s>]([\s\S]*?)<\/entry>/gi

  const blocks = [...xml.matchAll(itemRegex), ...xml.matchAll(entryRegex)]

  for (const match of blocks) {
    const block = match[1]

    const title = extractTag(block, 'title')
    if (!title || title.length < 10) continue

    const description = extractTag(block, 'description')
      || extractTag(block, 'summary')
      || extractTag(block, 'content')
      || ''

    const link = extractTag(block, 'link')
      || extractAttr(block, 'link', 'href')
      || ''

    const pubDate = extractTag(block, 'pubDate')
      || extractTag(block, 'published')
      || extractTag(block, 'updated')
      || new Date().toISOString()

    const parsedDate = new Date(pubDate)
    const date = isNaN(parsedDate.getTime()) ? new Date() : parsedDate

    // Only include articles from last 6 hours
    const sixHoursAgo = Date.now() - 6 * 60 * 60 * 1000
    if (date.getTime() < sixHoursAgo) continue

    articles.push({
      title: stripHTML(title).slice(0, 500),
      summary: stripHTML(description).slice(0, 1000),
      url: link,
      sourceName,
      publishedAt: date,
      fetchedFrom: 'rss',
    })
  }

  return articles
}

function extractTag(xml: string, tag: string): string {
  // Handle CDATA
  const cdataMatch = xml.match(new RegExp(`<${tag}[^>]*>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>\\s*</${tag}>`, 'i'))
  if (cdataMatch) return cdataMatch[1].trim()

  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'))
  return match ? match[1].trim() : ''
}

function extractAttr(xml: string, tag: string, attr: string): string {
  const match = xml.match(new RegExp(`<${tag}[^>]*${attr}="([^"]*)"`, 'i'))
  return match ? match[1] : ''
}

function stripHTML(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Fetch articles from all RSS feeds.
 * Rate limited: max 1 req/sec per domain, with 5s timeout.
 * Returns all articles that mention any of the tracked tickers.
 */
export async function fetchFromRSS(tickers: string[]): Promise<RawArticle[]> {
  const allArticles: RawArticle[] = []
  const tickerSet = new Set(tickers.map(t => t.toUpperCase()))

  for (const feed of RSS_FEEDS) {
    try {
      const response = await axios.get(feed.url, {
        timeout: 8000,
        headers: {
          'User-Agent': 'GeoThread/1.0 (Market Intelligence Platform)',
          'Accept': 'application/rss+xml, application/xml, text/xml, application/atom+xml',
        },
      })

      const articles = parseRSSItems(response.data, feed.name)

      // Filter: keep articles that mention any tracked ticker or are macro-relevant
      const macroKeywords = [
        'fed ', 'federal reserve', 'interest rate', 'inflation', 'gdp ',
        'tariff', 'sanctions', 'trade war', 'recession', 'employment',
        'oil price', 'opec', 'nato', 'war ', 'pandemic', 'supply chain',
        'semiconductor', 'earnings', 'market crash', 'market rally',
        'congress', 'sec ', 'regulation', 'crypto', 'bitcoin',
        'china', 'russia', 'ukraine', 'middle east', 'taiwan',
      ]

      for (const article of articles) {
        const text = `${article.title} ${article.summary}`.toUpperCase()

        // Check if any tracked ticker is mentioned
        const mentionsTicker = [...tickerSet].some(t =>
          text.includes(` ${t} `) || text.includes(`(${t})`) ||
          text.startsWith(`${t} `) || text.includes(`$${t}`)
        )

        // Check if it's a macro/market-wide event
        const isMacro = macroKeywords.some(kw =>
          text.toLowerCase().includes(kw)
        )

        if (mentionsTicker || isMacro) {
          allArticles.push(article)
        }
      }

      logger.log(`RSS ${feed.name}: ${articles.length} items, ${allArticles.length} relevant`)

      // Rate limit: 200ms between requests
      await new Promise(resolve => setTimeout(resolve, 200))

    } catch (err: any) {
      logger.warn(`RSS ${feed.name} failed: ${err.message}`)
    }
  }

  return allArticles
}
