import { Injectable, Logger } from '@nestjs/common'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'
import { reportIngestionError } from '../../../common/logging/ingestion-error.report'

interface ShortInterestData {
  settlementDate: string
  issueSymbol: string
  currentShortInterest: number
  previousShortInterest: number
  percentChange: number
  averageDailyVolume: number
  daysTocover: number
  percentOfFloat: number
}

@Injectable()
export class DarkPoolService {
  private readonly logger = new Logger(DarkPoolService.name)
  private readonly finraShortInterestUrl = 'https://www.finra.org/finra-data/short-interest/data'
  private readonly cboeDarkPoolUrl = 'https://cdn.cboe.com/data/us/equities/market_volume/dark_pool.json'
  private readonly maxRetries = 3
  private readonly baseDelay = 300

  constructor(private prisma: PrismaService) {}

  private async fetchWithRetry<T>(url: string): Promise<T> {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const { data } = await axios.get<T>(url, {
          timeout: 20000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        })
        return data
      } catch (err) {
        const axiosErr = err as AxiosError
        if (attempt === this.maxRetries) {
          throw err
        }
        const delay = this.baseDelay * Math.pow(2, attempt - 1)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    throw new Error('Unexpected retry loop exit')
  }

  async fetchShortInterestData(): Promise<ShortInterestData[]> {
    try {
      const url = `${this.finraShortInterestUrl}?sortField=currentShortInterest&sortOrder=DESC&page=1&rows=500`
      const data = await this.fetchWithRetry<any>(url)
      return data?.data || []
    } catch (err: any) {
      reportIngestionError({
        source: 'DarkPoolService',
        operation: 'fetchShortInterestData',
        error: err.message,
        stack: err.stack,
      })
      return []
    }
  }

  async fetchDarkPoolVolume(): Promise<Array<{ ticker: string; darkPoolVolume: number; totalVolume: number; darkPoolPct: number }>> {
    try {
      const data = await this.fetchWithRetry<any>(this.cboeDarkPoolUrl)
      if (data?.data) {
        return data.data.map((item: any) => ({
          ticker: item.symbol || '',
          darkPoolVolume: item.dark_pool_volume || 0,
          totalVolume: item.total_volume || 0,
          darkPoolPct: item.dark_pool_pct || 0,
        }))
      }
      return []
    } catch (err: any) {
      reportIngestionError({
        source: 'DarkPoolService',
        operation: 'fetchDarkPoolVolume',
        error: err.message,
        stack: err.stack,
      })
      return []
    }
  }

  async saveDarkPoolActivity(records: any[]): Promise<number> {
    let saved = 0
    for (const record of records) {
      try {
        await this.prisma.darkPoolActivity.upsert({
          where: { ticker_date: { ticker: record.ticker.toUpperCase(), date: record.date } },
          update: {
            darkPoolVolume: record.darkPoolVolume ?? null,
            totalVolume: record.totalVolume ?? null,
            darkPoolPct: record.darkPoolPct ?? null,
            shortInterest: record.shortInterest ?? null,
            shortRatio: record.shortRatio ?? null,
            daysTocover: record.daysTocover ?? null,
            fetchedAt: new Date(),
          },
          create: {
            ticker: record.ticker.toUpperCase(),
            date: record.date,
            darkPoolVolume: record.darkPoolVolume ?? null,
            totalVolume: record.totalVolume ?? null,
            darkPoolPct: record.darkPoolPct ?? null,
            shortInterest: record.shortInterest ?? null,
            shortRatio: record.shortRatio ?? null,
            daysTocover: record.daysTocover ?? null,
          },
        })
        saved++
      } catch (err: any) {
        this.logger.warn(`Failed to save dark pool for ${record.ticker}: ${err.message}`)
      }
    }
    return saved
  }

  async fetchAndSave(): Promise<{ fetched: number; saved: number }> {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const records: any[] = []

    const si = await this.fetchShortInterestData()
    si.forEach(item => records.push({
      ticker: item.issueSymbol,
      date: new Date(item.settlementDate),
      shortInterest: item.currentShortInterest,
      shortRatio: item.previousShortInterest,
      daysTocover: item.daysTocover,
    }))

    const dp = await this.fetchDarkPoolVolume()
    dp.forEach(item => {
      const existing = records.find(r => r.ticker === item.ticker)
      if (existing) {
        existing.darkPoolVolume = item.darkPoolVolume
        existing.totalVolume = item.totalVolume
        existing.darkPoolPct = item.darkPoolPct
      } else {
        records.push({ ticker: item.ticker, date: today, ...item })
      }
    })

    const saved = await this.saveDarkPoolActivity(records)
    return { fetched: records.length, saved }
  }

  async getDarkPoolHistory(ticker: string, limit = 90) {
    return this.prisma.darkPoolActivity.findMany({
      where: { ticker: ticker.toUpperCase() },
      orderBy: { date: 'desc' },
      take: limit,
    })
  }

  async getTopDarkPoolActivity(limit = 25) {
    const results = await this.prisma.darkPoolActivity.groupBy({
      by: ['ticker'],
      _avg: { darkPoolPct: true, darkPoolVolume: true, daysTocover: true },
      _max: { date: true },
      orderBy: { _avg: { darkPoolPct: 'desc' } },
      take: limit,
    })
    return results.map(r => ({
      ticker: r.ticker,
      avgDarkPoolPct: r._avg.darkPoolPct,
      avgDarkPoolVolume: r._avg.darkPoolVolume,
      avgDaysTocover: r._avg.daysTocover,
      latestDate: r._max.date,
    }))
  }
}
