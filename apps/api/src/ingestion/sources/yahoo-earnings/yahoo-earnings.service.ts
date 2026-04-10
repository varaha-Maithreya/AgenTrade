import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'

interface YahooEarningsCalendarItem {
  startDate: string
  ticker: string
  epsEstimate?: number
  epsActual?: number
  revenueEstimate?: number
  revenueActual?: number
  quoteType?: string
}

interface YahooEarningsResponse {
  earningsCalendar: YahooEarningsCalendarItem[]
  maxAge?: number
}

@Injectable()
export class YahooEarningsService {
  private readonly logger = new Logger(YahooEarningsService.name)
  private readonly baseUrl = 'https://query1.finance.yahoo.com/v11/finance/earningsCalendar'
  private readonly maxRetries = 3
  private readonly baseDelay = 300

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  private async fetchWithRetry<T>(url: string, params: Record<string, any>): Promise<T> {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const { data } = await axios.get<T>(url, {
          params,
          timeout: 15000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        })
        return data
      } catch (err) {
        const axiosErr = err as AxiosError
        if (attempt === this.maxRetries) {
          this.logger.error(`Yahoo Finance request failed after ${attempt} attempts: ${axiosErr.message}`)
          throw err
        }
        const delay = this.baseDelay * Math.pow(2, attempt - 1)
        this.logger.warn(`Yahoo Finance request failed (attempt ${attempt}), retrying in ${delay}ms`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    throw new Error('Unexpected retry loop exit')
  }

  async fetchEarningsBySymbols(symbols: string[]): Promise<YahooEarningsCalendarItem[]> {
    if (symbols.length === 0) return []

    const symbolStr = symbols.map(s => s.toUpperCase()).join(',')
    this.logger.log(`Fetching Yahoo earnings for: ${symbolStr}`)

    try {
      const params = { symbols: symbolStr }
      const data = await this.fetchWithRetry<YahooEarningsResponse>(this.baseUrl, params)

      const events = data.earningsCalendar || []
      this.logger.log(`Fetched ${events.length} Yahoo earnings events`)
      return events
    } catch (err) {
      this.logger.error(`Failed to fetch Yahoo earnings for ${symbolStr}: ${err}`)
      return []
    }
  }

  async saveEarningsEvents(events: YahooEarningsCalendarItem[]): Promise<number> {
    let saved = 0

    for (const event of events) {
      try {
        const reportDate = new Date(event.startDate)
        if (isNaN(reportDate.getTime())) continue

        const epsActual = event.epsActual ?? null
        const reported = epsActual !== null

        const surprisePct =
          epsActual !== null && event.epsEstimate && event.epsEstimate !== 0
            ? ((epsActual - event.epsEstimate) / Math.abs(event.epsEstimate)) * 100
            : null

        await this.prisma.earningsEvent.upsert({
          where: {
            ticker_reportDate: {
              ticker: event.ticker,
              reportDate,
            },
          },
          update: {
            epsActual,
            revenueActual: event.revenueActual ?? null,
            surprisePct,
            reported,
            fetchedAt: new Date(),
          },
          create: {
            ticker: event.ticker,
            reportDate,
            epsEstimate: event.epsEstimate ?? null,
            epsActual,
            revenueEstimate: event.revenueEstimate ?? null,
            revenueActual: event.revenueActual ?? null,
            surprisePct,
            reported,
            companyName: event.quoteType || null,
          },
        })

        saved++
      } catch (err) {
        this.logger.error(`Failed to save Yahoo earnings event for ${event.ticker}: ${err}`)
      }
    }

    return saved
  }

  async fetchAndSaveBySymbols(symbols: string[]): Promise<{ fetched: number; saved: number }> {
    const events = await this.fetchEarningsBySymbols(symbols)
    const saved = await this.saveEarningsEvents(events)
    return { fetched: events.length, saved }
  }

  async fetchAndSavePortfolioEarnings(): Promise<{ fetched: number; saved: number }> {
    const holdings = await this.prisma.portfolioHolding.findMany({ select: { ticker: true } })
    const tickers = holdings.map(h => h.ticker)

    if (tickers.length === 0) {
      this.logger.warn('No portfolio holdings found for Yahoo earnings fetch')
      return { fetched: 0, saved: 0 }
    }

    const batchSize = 20
    let totalFetched = 0
    let totalSaved = 0

    for (let i = 0; i < tickers.length; i += batchSize) {
      const batch = tickers.slice(i, i + batchSize)
      const result = await this.fetchAndSaveBySymbols(batch)
      totalFetched += result.fetched
      totalSaved += result.saved
      await new Promise(resolve => setTimeout(resolve, 200))
    }

    return { fetched: totalFetched, saved: totalSaved }
  }
}
