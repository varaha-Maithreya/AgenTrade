import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'
import { reportIngestionError } from '../../../common/logging/ingestion-error.report'

interface FinnhubIPOCalendarResponse {
  ipoCalendar: Array<{
    date: string
    symbol: string
    name: string
    status: string
    price: string
    numberOfShares: number
    totalSharesValue: number
  }>
}

@Injectable()
export class IPOService {
  private readonly logger = new Logger(IPOService.name)
  private readonly baseUrl = 'https://finnhub.io/api/v1'
  private readonly apiKey: string

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    this.apiKey = this.config.get<string>('FINNHUB_KEY') || ''
  }

  async fetchIPOCalendar(fromDate: string, toDate: string): Promise<FinnhubIPOCalendarResponse['ipoCalendar']> {
    if (!this.apiKey) return []
    try {
      const response = await axios.get<FinnhubIPOCalendarResponse>(`${this.baseUrl}/calendar/ipo`, {
        params: { from: fromDate, to: toDate, token: this.apiKey },
        timeout: 10000,
      })
      return response.data.ipoCalendar || []
    } catch (err: any) {
      reportIngestionError({ source: 'IPOService', operation: 'fetchIPOCalendar', error: err.message })
      return []
    }
  }

  async fetchAndSaveUpcoming(daysAhead = 90): Promise<number> {
    const from = new Date().toISOString().split('T')[0]
    const to = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    const events = await this.fetchIPOCalendar(from, to)
    return this.saveIPOEvents(events)
  }

  async fetchAndSaveRecent(daysBack = 30): Promise<number> {
    const to = new Date().toISOString().split('T')[0]
    const from = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    const events = await this.fetchIPOCalendar(from, to)
    return this.saveIPOEvents(events)
  }

  async saveIPOEvents(events: FinnhubIPOCalendarResponse['ipoCalendar']): Promise<number> {
    let saved = 0
    for (const event of events) {
      try {
        await this.prisma.iPOEvent.upsert({
          where: { companyName_expectedDate: { companyName: event.name, expectedDate: new Date(event.date) } },
          create: {
            ticker:       event.symbol || null,
            companyName:  event.name,
            expectedDate: new Date(event.date),
            status:       event.status,
            priceRangeLow:  null, // Finnhub string price is complex to parse reliably
            priceRangeHigh: null,
            shares:       event.numberOfShares ? Number(event.numberOfShares) : null,
          },
          update: {
            status:     event.status,
            ticker:     event.symbol || null,
          },
        })
        saved++
      } catch (e) {}
    }
    return saved
  }

  async getUpcomingIPOs() {
    return this.prisma.iPOEvent.findMany({
      where: { expectedDate: { gte: new Date() } },
      orderBy: { expectedDate: 'asc' },
    })
  }

  async getRecentIPOs(limit = 20) {
    return this.prisma.iPOEvent.findMany({
      where: { expectedDate: { lt: new Date() } },
      orderBy: { expectedDate: 'desc' },
      take: limit,
    })
  }
}
