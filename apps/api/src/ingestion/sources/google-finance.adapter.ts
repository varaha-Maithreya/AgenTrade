import axios, { AxiosError } from 'axios'
import { RawArticle } from './newsapi.adapter'
import { Logger } from '@nestjs/common'
import { reportIngestionError } from '../../common/logging/ingestion-error.report'

const logger = new Logger('GoogleFinanceAdapter')

/**
 * Scrape Google Finance for news and quote data.
 * No API key required — uses the public Google Finance web pages.
 * Rate limited: max 1 request per 2 seconds.
 */

const GOOGLE_FINANCE_BASE = 'https://www.google.com/finance'

interface GoogleQuote {
  ticker: string
  price: number
  change: number
  changePercent: number
  name: string
}

/**
 * Fetch news articles from Google Finance for given tickers.
 * Scrapes the public HTML page — no API key needed.
 */
export async function fetchFromGoogleFinance(tickers: string[]): Promise<RawArticle[]> {
  const allArticles: RawArticle[] = []

  // Process in batches of 5 to be respectful
  for (let i = 0; i < Math.min(tickers.length, 20); i++) {
    const ticker = tickers[i]
    try {
      const articles = await scrapeTickerNews(ticker)
      allArticles.push(...articles)

      // Rate limit: 1.5s between requests
      await new Promise(resolve => setTimeout(resolve, 1500))
    } catch (err: any) {
      logger.warn(`Google Finance ${ticker}: ${err.message}`)
    }
  }

  // Also grab the main market news page
  try {
    const marketNews = await scrapeMarketNews()
    allArticles.push(...marketNews)
  } catch (err: any) {
    logger.warn(`Google Finance market news: ${err.message}`)
  }

  logger.log(`Google Finance: ${allArticles.length} articles scraped`)
  return allArticles
}

async function scrapeTickerNews(ticker: string): Promise<RawArticle[]> {
  const url = `${GOOGLE_FINANCE_BASE}/quote/${ticker}:NASDAQ`
  const response = await axios.get(url, {
    timeout: 10000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  })

  const html = response.data as string
  return extractNewsFromHTML(html, `Google Finance (${ticker})`)
}

async function scrapeMarketNews(): Promise<RawArticle[]> {
  const response = await axios.get(`${GOOGLE_FINANCE_BASE}/`, {
    timeout: 10000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  })

  return extractNewsFromHTML(response.data, 'Google Finance')
}

function extractNewsFromHTML(html: string, sourceName: string): RawArticle[] {
  const articles: RawArticle[] = []

  // Google Finance wraps news in divs with data-article-url or anchor tags
  // Extract article links and titles from the HTML using regex patterns
  // Pattern 1: News card with title and source
  const linkPattern = /<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi

  // Extract all external news links
  const seen = new Set<string>()
  let match

  while ((match = linkPattern.exec(html)) !== null) {
    const url = match[1]
    const textContent = stripHTML(match[2]).trim()

    // Filter: must be an external news link with meaningful title
    if (
      url.includes('google.com') ||
      url.includes('youtube.com') ||
      url.includes('accounts.google') ||
      textContent.length < 20 ||
      textContent.length > 500 ||
      seen.has(url)
    ) continue

    seen.add(url)

    // Check if it looks like a news headline
    const looksLikeNews = /[A-Z]/.test(textContent[0]) &&
      (textContent.includes(' ') && textContent.split(' ').length >= 3)

    if (!looksLikeNews) continue

    articles.push({
      title: textContent.slice(0, 500),
      summary: '',
      url,
      sourceName,
      publishedAt: new Date(), 
      fetchedFrom: 'google_finance',
    })
  }

  return articles.slice(0, 15) // Cap at 15 articles per page
}

/**
 * Scrape current quote data from Google Finance.
 * Returns price, change, name for a ticker.
 */
export async function scrapeGoogleQuote(ticker: string): Promise<GoogleQuote | null> {
  let lastErr: any
  try {
    // Try NASDAQ first, then NYSE
    for (const exchange of ['NASDAQ', 'NYSE']) {
      try {
        const url = `${GOOGLE_FINANCE_BASE}/quote/${ticker}:${exchange}`
        const response = await axios.get(url, {
          timeout: 8000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'text/html',
          },
        })

        const html = response.data as string

        // Extract price from the page
        const priceMatch = html.match(/data-last-price="([0-9.]+)"/)
        const changeMatch = html.match(/data-last-normal-market-change="([+-]?[0-9.]+)"/)
        const pctMatch = html.match(/data-last-normal-market-change-pct="([+-]?[0-9.]+)"/)

        if (priceMatch) {
          return {
            ticker,
            price: parseFloat(priceMatch[1]),
            change: changeMatch ? parseFloat(changeMatch[1]) : 0,
            changePercent: pctMatch ? parseFloat(pctMatch[1]) : 0,
            name: ticker,
          }
        }
      } catch (e) {
        lastErr = e
      }
    }
    
    if (lastErr) {
      logger.debug(`Google Quote scrape failed for ${ticker}: ${lastErr.message}`)
    }
    return null
  } catch (err: any) {
    reportIngestionError({
      source: 'GoogleFinanceAdapter',
      operation: 'scrapeGoogleQuote',
      ticker,
      error: err.message,
      stack: err.stack,
    })
    return null
  }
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
