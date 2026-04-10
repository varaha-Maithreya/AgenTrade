import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'

interface FinnhubDividendResponse {
  symbol: string
  dividends: Array<{
    date: string
    label: string
    adjDividend: number
    dividend: number
    recordDate: string
    paymentDate: string
    declarationDate: string
  }>
}

interface FinnhubQuoteResponse {
  c: number  // current price
  h: number  // high
  l: number  // low
  o: number  // open
  pc: number // previous close
  t: number  // timestamp
}

@Injectable()
export class DividendsService {
  private readonly logger = new Logger(DividendsService.name)
  private readonly baseUrl = 'https://finnhub.io/api/v1/stock/dividend'
  private readonly quoteUrl = 'https://finnhub.io/api/v1/quote'
  private readonly maxRetries = 3
  private readonly baseDelay = 200

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  private getApiKey(): string {
    const key = this.config.get<string>('FINNHUB_API_KEY')
    if (!key) {
      this.logger.warn('FINNHUB_API_KEY not configured — dividend ingestion will be skipped')
    }
    return key || ''
  }

  private async fetchWithRetry<T>(url: string, params: Record<string, any>): Promise<T> {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const { data } = await axios.get<T>(url, {
          params,
          timeout: 15000,
        })
        return data
      } catch (err) {
        const axiosErr = err as AxiosError
        if (attempt === this.maxRetries) {
          this.logger.error(`Finnhub request failed after ${attempt} attempts: ${axiosErr.message} (${url})`)
          throw err
        }
        const delay = this.baseDelay * Math.pow(2, attempt - 1)
        this.logger.warn(`Finnhub request failed (attempt ${attempt}), retrying in ${delay}ms: ${axiosErr.message}`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    throw new Error('Unexpected retry loop exit')
  }

  async fetchDividendsForTicker(
    ticker: string,
    fromDate: string,
    toDate: string,
  ): Promise<FinnhubDividendResponse['dividends']> {
    const apiKey = this.getApiKey()
    if (!apiKey) return []

    try {
      const params = {
        symbol: ticker,
        from: fromDate,
        to: toDate,
        token: apiKey,
      }

      this.logger.log(`Fetching dividends for ${ticker} from ${fromDate} to ${toDate}`)
      const data = await this.fetchWithRetry<FinnhubDividendResponse>(this.baseUrl, params)

      this.logger.log(`Fetched ${data.dividends?.length || 0} dividend events for ${ticker}`)
      return data.dividends || []
    } catch (err) {
      this.logger.error(`Failed to fetch dividends for ${ticker}`, err)
      return []
    }
  }

  async fetchDividendsForTickers(
    tickers: string[],
    daysBack = 365,
  ): Promise<Array<{ ticker: string; dividends: FinnhubDividendResponse['dividends'] }>> {
    const results: Array<{ ticker: string; dividends: FinnhubDividendResponse['dividends'] }> = []

    for (const ticker of tickers) {
      try {
        const from = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
        const to = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
        const dividends = await this.fetchDividendsForTicker(ticker, from, to)
        results.push({ ticker, dividends })

        await new Promise(resolve => setTimeout(resolve, 300))
      } catch (err) {
        this.logger.error(`Failed to fetch dividends for ${ticker}: ${err}`)
      }
    }

    return results
  }

  async getCurrentPrice(ticker: string): Promise<number | null> {
    const apiKey = this.getApiKey()
    if (!apiKey) return null

    try {
      const params = { symbol: ticker, token: apiKey }
      const data = await this.fetchWithRetry<FinnhubQuoteResponse>(this.quoteUrl, params)
      return data.c && data.c > 0 ? data.c : null
    } catch (err) {
      this.logger.error(`Failed to fetch price for ${ticker}`, err)
      return null
    }
  }

  async detectFrequency(ticker: string): Promise<string | null> {
    const dividends = await this.prisma.dividendEvent.findMany({
      where: { ticker },
      orderBy: { paymentDate: 'desc' },
      take: 12,
    })

    if (dividends.length < 3) return null

    const intervals: number[] = []
    for (let i = 1; i < dividends.length; i++) {
      const diffMs = dividends[i - 1].paymentDate.getTime() - dividends[i].paymentDate.getTime()
      const diffDays = diffMs / (1000 * 60 * 60 * 24)
      intervals.push(diffDays)
    }

    const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length

    if (avgInterval <= 35) return 'monthly'
    if (avgInterval <= 100) return 'quarterly'
    if (avgInterval <= 200) return 'semi-annual'
    return 'annual'
  }

  async calculateAnnualYield(ticker: string, currentPrice: number | null): Promise<number | null> {
    if (!currentPrice || currentPrice <= 0) return null

    const dividends = await this.prisma.dividendEvent.findMany({
      where: { ticker },
      orderBy: { paymentDate: 'desc' },
      take: 4,
    })

    if (dividends.length === 0) return null

    const totalRecent = dividends.reduce((sum, d) => sum + d.amount, 0)
    const annualized = dividends.length >= 4
      ? totalRecent
      : (totalRecent / dividends.length) * 4

    return (annualized / currentPrice) * 100
  }

  async saveDividendEvents(
    events: Array<{ ticker: string; dividends: FinnhubDividendResponse['dividends'] }>,
  ): Promise<number> {
    let saved = 0

    for (const { ticker, dividends } of events) {
      for (const div of dividends) {
        try {
          const paymentDate = new Date(div.paymentDate)
          const exDate = new Date(div.date)
          const recordDate = div.recordDate ? new Date(div.recordDate) : null
          const declaredDate = div.declarationDate ? new Date(div.declarationDate) : null

          const frequency = await this.detectFrequency(ticker)
          const currentPrice = await this.getCurrentPrice(ticker)
          const annualYield = await this.calculateAnnualYield(ticker, currentPrice)

          await this.prisma.dividendEvent.upsert({
            where: {
              ticker_paymentDate_amount: {
                ticker,
                paymentDate,
                amount: div.adjDividend,
              },
            },
            update: {
              fetchedAt: new Date(),
            },
            create: {
              ticker,
              paymentDate,
              exDate,
              recordDate,
              declaredDate,
              amount: div.adjDividend,
              currency: 'USD',
              frequency,
              annualYield,
            },
          })

          saved++
        } catch (err) {
          this.logger.error(`Failed to save dividend event for ${ticker}: ${err}`)
        }
      }
    }

    return saved
  }

  async fetchAndSaveForTickers(tickers: string[], daysBack = 365): Promise<{ fetched: number; saved: number }> {
    const results = await this.fetchDividendsForTickers(tickers, daysBack)
    const totalFetched = results.reduce((sum, r) => sum + r.dividends.length, 0)
    const saved = await this.saveDividendEvents(results)
    return { fetched: totalFetched, saved }
  }

  async getPortfolioTickers(): Promise<string[]> {
    const holdings = await this.prisma.portfolioHolding.findMany({
      select: { ticker: true },
    })
    return holdings.map(h => h.ticker)
  }

  async getUpcomingDividendsForPortfolio(): Promise<any[]> {
    const holdings = await this.prisma.portfolioHolding.findMany({
      select: { ticker: true },
    })

    if (holdings.length === 0) return []

    const tickers = holdings.map(h => h.ticker)
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const threeMonthsOut = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)

    return this.prisma.dividendEvent.findMany({
      where: {
        ticker: { in: tickers },
        exDate: { gte: today, lte: threeMonthsOut },
      },
      orderBy: { exDate: 'asc' },
    })
  }

  async getDividendHistoryForTicker(ticker: string): Promise<any[]> {
    return this.prisma.dividendEvent.findMany({
      where: { ticker },
      orderBy: { paymentDate: 'desc' },
      take: 50,
    })
  }

  async getDividendYieldsForPortfolio(): Promise<Array<{ ticker: string; annualYield: number | null; currentPrice: number | null; lastDividendAmount: number | null; frequency: string | null }>> {
    const holdings = await this.prisma.portfolioHolding.findMany({
      select: { ticker: true },
    })

    if (holdings.length === 0) return []

    const results: Array<{ ticker: string; annualYield: number | null; currentPrice: number | null; lastDividendAmount: number | null; frequency: string | null }> = []

    for (const holding of holdings) {
      try {
        const currentPrice = await this.getCurrentPrice(holding.ticker)
        const annualYield = await this.calculateAnnualYield(holding.ticker, currentPrice)
        const frequency = await this.detectFrequency(holding.ticker)

        const lastDividend = await this.prisma.dividendEvent.findFirst({
          where: { ticker: holding.ticker },
          orderBy: { paymentDate: 'desc' },
          select: { amount: true },
        })

        results.push({
          ticker: holding.ticker,
          annualYield,
          currentPrice,
          lastDividendAmount: lastDividend?.amount ?? null,
          frequency,
        })

        await new Promise(resolve => setTimeout(resolve, 300))
      } catch (err) {
        this.logger.error(`Failed to calculate yield for ${holding.ticker}: ${err}`)
      }
    }

    return results
  }
}
