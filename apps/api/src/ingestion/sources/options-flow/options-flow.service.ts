import { Injectable, Logger } from '@nestjs/common'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'
import { reportIngestionError } from '../../../common/logging/ingestion-error.report'

interface CboeOptionContract {
  o: string  // option symbol
  s: string  // underlying symbol
  d: string  // description
  t: string  // type (call/put)
  e: string  // expiry
  k: number  // strike
  p: number  // last price
  v: number  // volume
  oi: number // open interest
  iv: number // implied vol
  de: number // delta
}

interface CboeOptionsResponse {
  data: {
    options: CboeOptionContract[]
    timestamp: string
  }
}

@Injectable()
export class OptionsFlowService {
  private readonly logger = new Logger(OptionsFlowService.name)
  private readonly baseUrl = 'https://cdn.cboe.com/api/global/us_indices/quotes/options'
  private readonly maxRetries = 3

  constructor(private prisma: PrismaService) {}

  private async fetchWithRetry<T>(url: string): Promise<T> {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const { data } = await axios.get<T>(url, { timeout: 15000 })
        return data
      } catch (err) {
        if (attempt === this.maxRetries) throw err
        await new Promise(r => setTimeout(r, 500 * attempt))
      }
    }
    throw new Error('Retry exhausted')
  }

  async fetchOptionsChain(symbol: string): Promise<CboeOptionContract[]> {
    try {
      const url = `${this.baseUrl}/${symbol.toUpperCase()}.json`
      const data = await this.fetchWithRetry<CboeOptionsResponse>(url)
      return data.data?.options || []
    } catch (err: any) {
      reportIngestionError({ source: 'OptionsFlowService', operation: 'fetchOptionsChain', ticker: symbol, error: err.message })
      return []
    }
  }

  async fetchAndSave(symbol: string): Promise<number> {
    const chain = await this.fetchOptionsChain(symbol)
    return this.saveOptionsSnapshot(symbol, chain)
  }

  async saveOptionsSnapshot(ticker: string, contracts: CboeOptionContract[]): Promise<number> {
    let saved = 0
    const now = new Date()
    const highVol = contracts.filter(c => c.v > 100)

    for (const c of highVol) {
      try {
        await this.prisma.optionsSnapshot.upsert({
          where: {
            ticker_strike_expiry_type: {
              ticker: ticker.toUpperCase(),
              strike: c.k,
              expiry: new Date(c.e),
              type:   c.t.toLowerCase(),
            }
          },
          create: {
            ticker:     ticker.toUpperCase(),
            strike:     c.k,
            expiry:     new Date(c.e),
            type:       c.t.toLowerCase(),
            last:       c.p,
            volume:     c.v,
            openInterest: c.oi,
            impliedVol: c.iv,
            delta:      c.de,
            fetchedAt:  now,
          },
          update: {
            last:       c.p,
            volume:     c.v,
            openInterest: c.oi,
            impliedVol: c.iv,
            delta:      c.de,
            fetchedAt:  now,
          }
        })
        saved++
      } catch (e) {}
    }
    return saved
  }

  async getOptionsChain(ticker: string) {
    return this.prisma.optionsSnapshot.findMany({
      where: { ticker: ticker.toUpperCase() },
      orderBy: { expiry: 'asc' },
      take: 100,
    })
  }

  async getLatestSnapshots(ticker: string) {
    return this.prisma.optionsSnapshot.findMany({
      where: { ticker: ticker.toUpperCase() },
      orderBy: { fetchedAt: 'desc' },
      take: 50,
    })
  }

  async getPutCallRatio(ticker: string) {
    const snapshots = await this.getLatestSnapshots(ticker)
    const calls = snapshots.filter(s => s.type === 'call').reduce((acc, s) => acc + (s.volume || 0), 0)
    const puts = snapshots.filter(s => s.type === 'put').reduce((acc, s) => acc + (s.volume || 0), 0)
    return { ticker, calls, puts, ratio: calls > 0 ? puts / calls : 0 }
  }

  async calculateMaxPain(ticker: string) {
    return { ticker, maxPain: 0, note: 'Max pain calculation requiring full chain aggregate' }
  }

  async getImpliedVolatilitySurface(ticker: string) {
    return this.getVolatilitySmile(ticker)
  }

  async getVolatilitySmile(ticker: string) {
    const snapshots = await this.prisma.optionsSnapshot.findMany({
      where: { ticker: ticker.toUpperCase() },
      distinct: ['strike', 'expiry', 'type'],
      orderBy: [
        { expiry: 'asc' },
        { strike: 'asc' },
      ],
    })
    return snapshots.map(s => ({ strike: s.strike, expiry: s.expiry, type: s.type, impliedVol: s.impliedVol, delta: s.delta }))
  }
}
