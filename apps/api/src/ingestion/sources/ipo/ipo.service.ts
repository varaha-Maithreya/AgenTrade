import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'

interface FinnhubIPOCalendarResponse {
  ipoCalendar: Array<{
    date: string
    symbol: string
    name: string
    expectedPrice: string
    numberOfShares: string
    status: string
    exchange: string
    industry?: string
    description?: string
  }>
}

@Injectable()
export class IPOService {
  private readonly logger = new Logger(IPOService.name)
  private readonly baseUrl = 'https://finnhub.io/api/v1/calendar/ipo'
  private readonly maxRetries = 3
  private readonly baseDelay = 200

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  private getApiKey(): string {
    const key = this.config.get<string>('FINNHUB_API_KEY')
    if (!key) {
      this.logger.warn('FINNHUB_API_KEY not configured — IPO calendar ingestion will be skipped')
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

  async fetchIPOCalendar(fromDate: string, toDate: string): Promise<FinnhubIPOCalendarResponse['ipoCalendar']> {
    const apiKey = this.getApiKey()
    if (!apiKey) return []

    try {
      const params = {
        from: fromDate,
        to: toDate,
        token: apiKey,
      }

      this.logger.log(`Fetching IPO calendar from ${fromDate} to ${toDate}`)
      const data = await this.fetchWithRetry<FinnhubIPOCalendarResponse>(this.baseUrl, params)

      this.logger.log(`Fetched ${data.ipoCalendar?.length || 0} IPO events`)
      return data.ipoCalendar || []
    } catch (err) {
      this.logger.error('Failed to fetch IPO calendar', err)
      return []
    }
  }

  async fetchUpcomingIPOs(daysAhead = 90): Promise<FinnhubIPOCalendarResponse['ipoCalendar']> {
    const from = new Date().toISOString().split('T')[0]
    const to = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    return this.fetchIPOCalendar(from, to)
  }

  async fetchRecentIPOs(daysBack = 90): Promise<FinnhubIPOCalendarResponse['ipoCalendar']> {
    const from = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    const to = new Date().toISOString().split('T')[0]
    return this.fetchIPOCalendar(from, to)
  }

  private parsePriceRange(priceStr: string): { low: number | null; high: number | null } {
    if (!priceStr || priceStr === 'N/A' || priceStr === '') {
      return { low: null, high: null }
    }

    const cleaned = priceStr.replace(/[$\s]/g, '')

    if (cleaned.includes('-')) {
      const parts = cleaned.split('-')
      const low = parseFloat(parts[0])
      const high = parseFloat(parts[1])
      return {
        low: isNaN(low) ? null : low,
        high: isNaN(high) ? null : high,
      }
    }

    const single = parseFloat(cleaned)
    if (!isNaN(single)) {
      return { low: single, high: single }
    }

    return { low: null, high: null }
  }

  private parseShares(sharesStr: string): number | null {
    if (!sharesStr || sharesStr === 'N/A' || sharesStr === '') return null

    const cleaned = sharesStr.replace(/[,\s]/g, '')
    const num = parseFloat(cleaned)
    return isNaN(num) ? null : num
  }

  async saveIPOEvents(events: FinnhubIPOCalendarResponse['ipoCalendar']): Promise<number> {
    let saved = 0

    for (const event of events) {
      try {
        const expectedDate = new Date(event.date)
        const priceRange = this.parsePriceRange(event.expectedPrice)
        const shares = this.parseShares(event.numberOfShares)

        const status = event.status?.toLowerCase() || 'upcoming'
        const normalizedStatus = ['upcoming', 'priced', 'withdrawn', 'completed'].includes(status)
          ? status
          : 'upcoming'

        await this.prisma.iPOEvent.upsert({
          where: {
            companyName_expectedDate: {
              companyName: event.name,
              expectedDate,
            },
          },
          update: {
            ticker: event.symbol || null,
            priceRangeLow: priceRange.low,
            priceRangeHigh: priceRange.high,
            shares,
            exchange: event.exchange || null,
            status: normalizedStatus,
            industry: event.industry || null,
            description: event.description || null,
            fetchedAt: new Date(),
          },
          create: {
            ticker: event.symbol || null,
            companyName: event.name,
            expectedDate,
            priceRangeLow: priceRange.low,
            priceRangeHigh: priceRange.high,
            shares,
            exchange: event.exchange || null,
            status: normalizedStatus,
            industry: event.industry || null,
            description: event.description || null,
          },
        })

        saved++
      } catch (err) {
        this.logger.error(`Failed to save IPO event for ${event.name}: ${err}`)
      }
    }

    return saved
  }

  async fetchAndSaveUpcoming(daysAhead = 90): Promise<{ fetched: number; saved: number }> {
    const events = await this.fetchUpcomingIPOs(daysAhead)
    const saved = await this.saveIPOEvents(events)
    return { fetched: events.length, saved }
  }

  async fetchAndSaveRecent(daysBack = 90): Promise<{ fetched: number; saved: number }> {
    const events = await this.fetchRecentIPOs(daysBack)
    const saved = await this.saveIPOEvents(events)
    return { fetched: events.length, saved }
  }

  async getUpcomingIPOs(): Promise<any[]> {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    return this.prisma.iPOEvent.findMany({
      where: {
        expectedDate: { gte: today },
        status: { in: ['upcoming', 'priced'] },
      },
      orderBy: { expectedDate: 'asc' },
    })
  }

  async getRecentIPOs(limit = 50): Promise<any[]> {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    return this.prisma.iPOEvent.findMany({
      where: {
        expectedDate: { lt: today },
      },
      orderBy: { expectedDate: 'desc' },
      take: limit,
    })
  }
}
