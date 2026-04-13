import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'
import { reportIngestionError } from '../../../common/logging/ingestion-error.report'

interface FinnhubEarningsCalendar {
  earningsCalendar: Array<{
    date: string
    symbol: string
    epsActual: number | null
    epsEstimate: number | null
    hour: string
    quarter: number
    year: number
    revenueActual: number | null
    revenueEstimate: number | null
  }>
}

@Injectable()
export class EarningsService {
  private readonly logger = new Logger(EarningsService.name)
  private readonly baseUrl = 'https://finnhub.io/api/v1'
  private readonly apiKey: string

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    this.apiKey = this.config.get<string>('FINNHUB_KEY') || ''
  }

  async fetchEarningsCalendar(fromDate: string, toDate: string): Promise<FinnhubEarningsCalendar['earningsCalendar']> {
    if (!this.apiKey) return []
    try {
      const response = await axios.get<FinnhubEarningsCalendar>(`${this.baseUrl}/calendar/earnings`, {
        params: { from: fromDate, to: toDate, token: this.apiKey },
        timeout: 10000,
      })
      return response.data.earningsCalendar || []
    } catch (err: any) {
      reportIngestionError({ source: 'EarningsService', operation: 'fetchEarningsCalendar', error: err.message })
      return []
    }
  }

  async fetchAndSaveUpcoming(daysAhead = 30): Promise<number> {
    const from = new Date().toISOString().split('T')[0]
    const to = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    const events = await this.fetchEarningsCalendar(from, to)
    return this.saveEarningsEvents(events)
  }

  async fetchAndSavePast(daysBack = 7): Promise<number> {
    const to = new Date().toISOString().split('T')[0]
    const from = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    const events = await this.fetchEarningsCalendar(from, to)
    return this.saveEarningsEvents(events)
  }

  async saveEarningsEvents(events: FinnhubEarningsCalendar['earningsCalendar']): Promise<number> {
    let saved = 0
    for (const event of events) {
      try {
        await this.prisma.earningsEvent.upsert({
          where: { ticker_reportDate: { ticker: event.symbol, reportDate: new Date(event.date) } },
          create: {
            ticker:         event.symbol,
            reportDate:     new Date(event.date),
            fiscalQuarter:  `Q${event.quarter}`,
            fiscalYear:     event.year,
            epsEstimate:    event.epsEstimate,
            epsActual:      event.epsActual,
            revenueEstimate: event.revenueEstimate,
            revenueActual:   event.revenueActual,
            reported:       event.epsActual !== null,
          },
          update: {
            epsActual:     event.epsActual,
            revenueActual: event.revenueActual,
            reported:      event.epsActual !== null,
          },
        })
        saved++
      } catch (e) {}
    }
    return saved
  }

  async getUpcomingEarningsForTickers(tickers: string[]) {
    return this.prisma.earningsEvent.findMany({
      where: { ticker: { in: tickers }, reportDate: { gte: new Date() } },
      orderBy: { reportDate: 'asc' },
    })
  }

  async getUpcomingEarningsForPortfolio() {
    const holdings = await this.prisma.portfolioHolding.findMany({ select: { ticker: true } })
    return this.getUpcomingEarningsForTickers(holdings.map(h => h.ticker))
  }

  async getEarningsSurprises(ticker: string, limit = 10) {
    return this.prisma.earningsEvent.findMany({
      where: { ticker: ticker.toUpperCase(), reported: true },
      orderBy: { reportDate: 'desc' },
      take: limit,
    })
  }

  async getEarningsForTicker(ticker: string) {
    return this.prisma.earningsEvent.findMany({
      where: { ticker: ticker.toUpperCase() },
      orderBy: { reportDate: 'desc' },
      take: 20,
    })
  }
}
