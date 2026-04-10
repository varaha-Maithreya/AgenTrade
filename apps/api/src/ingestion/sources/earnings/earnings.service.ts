import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'

interface FinnhubEarningsCalendar {
  earningsCalendar: Array<{
    date: string
    symbol: string
    epsEstimated: number
    epsActual?: number
    revenueEstimated: number
    revenueActual?: number
    hour?: string
    quarter?: number
    year?: number
  }>
  symbolsLeft: number
}

@Injectable()
export class EarningsService {
  private readonly logger = new Logger(EarningsService.name)
  private readonly baseUrl = 'https://finnhub.io/api/v1/calendar/earnings'
  private readonly maxRetries = 3
  private readonly baseDelay = 200

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  private getApiKey(): string {
    const key = this.config.get<string>('FINNHUB_API_KEY')
    if (!key) {
      this.logger.warn('FINNHUB_API_KEY not configured — earnings ingestion will be skipped')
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

  async fetchEarningsCalendar(fromDate: string, toDate: string): Promise<FinnhubEarningsCalendar['earningsCalendar']> {
    const apiKey = this.getApiKey()
    if (!apiKey) return []

    try {
      const params = {
        from: fromDate,
        to: toDate,
        token: apiKey,
      }

      this.logger.log(`Fetching earnings calendar from ${fromDate} to ${toDate}`)
      const data = await this.fetchWithRetry<FinnhubEarningsCalendar>(this.baseUrl, params)

      this.logger.log(`Fetched ${data.earningsCalendar?.length || 0} earnings events`)
      return data.earningsCalendar || []
    } catch (err) {
      this.logger.error('Failed to fetch earnings calendar', err)
      return []
    }
  }

  async fetchUpcomingEarnings(daysAhead = 30): Promise<FinnhubEarningsCalendar['earningsCalendar']> {
    const from = new Date().toISOString().split('T')[0]
    const to = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    return this.fetchEarningsCalendar(from, to)
  }

  async fetchPastEarnings(daysBack = 30): Promise<FinnhubEarningsCalendar['earningsCalendar']> {
    const from = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    const to = new Date().toISOString().split('T')[0]
    return this.fetchEarningsCalendar(from, to)
  }

  async saveEarningsEvents(
    events: FinnhubEarningsCalendar['earningsCalendar'],
  ): Promise<number> {
    let saved = 0

    for (const event of events) {
      try {
        const reportDate = new Date(event.date)
        const epsActual = event.epsActual ?? null
        const reported = epsActual !== null

        const surprisePct =
          epsActual !== null && event.epsEstimated && event.epsEstimated !== 0
            ? ((epsActual - event.epsEstimated) / Math.abs(event.epsEstimated)) * 100
            : null

        const fiscalQuarter = event.quarter ? `Q${event.quarter} ${event.year || ''}`.trim() : null

        await this.prisma.earningsEvent.upsert({
          where: {
            ticker_reportDate: {
              ticker: event.symbol,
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
            ticker: event.symbol,
            reportDate,
            epsEstimate: event.epsEstimated ?? null,
            epsActual,
            revenueEstimate: event.revenueEstimated ?? null,
            revenueActual: event.revenueActual ?? null,
            surprisePct,
            reported,
            fiscalQuarter,
            fiscalYear: event.year || null,
          },
        })

        saved++
      } catch (err) {
        this.logger.error(`Failed to save earnings event for ${event.symbol}: ${err}`)
      }
    }

    return saved
  }

  async fetchAndSaveUpcoming(daysAhead = 30): Promise<{ fetched: number; saved: number }> {
    const events = await this.fetchUpcomingEarnings(daysAhead)
    const saved = await this.saveEarningsEvents(events)
    return { fetched: events.length, saved }
  }

  async fetchAndSavePast(daysBack = 30): Promise<{ fetched: number; saved: number }> {
    const events = await this.fetchPastEarnings(daysBack)
    const saved = await this.saveEarningsEvents(events)
    return { fetched: events.length, saved }
  }

  async getUpcomingEarningsForTickers(tickers: string[]): Promise<any[]> {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    return this.prisma.earningsEvent.findMany({
      where: {
        ticker: { in: tickers },
        reportDate: { gte: today },
      },
      orderBy: { reportDate: 'asc' },
    })
  }

  async getUpcomingEarningsForPortfolio(): Promise<any[]> {
    const holdings = await this.prisma.portfolioHolding.findMany({
      select: { ticker: true },
    })

    if (holdings.length === 0) {
      return []
    }

    const tickers = holdings.map(h => h.ticker)
    return this.getUpcomingEarningsForTickers(tickers)
  }

  async getEarningsSurprises(ticker?: string, limit = 50): Promise<any[]> {
    const where: Record<string, any> = {
      reported: true,
      surprisePct: { not: null },
    }

    if (ticker) {
      where.ticker = ticker
    }

    return this.prisma.earningsEvent.findMany({
      where,
      orderBy: { reportDate: 'desc' },
      take: limit,
    })
  }

  async getEarningsForTicker(ticker: string): Promise<any[]> {
    return this.prisma.earningsEvent.findMany({
      where: { ticker },
      orderBy: { reportDate: 'desc' },
      take: 20,
    })
  }
}
