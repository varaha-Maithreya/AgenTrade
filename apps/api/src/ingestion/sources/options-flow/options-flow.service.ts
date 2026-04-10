import { Injectable, Logger } from '@nestjs/common'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'

interface CboeOptionContract {
  o: string  // option symbol
  s: string  // underlying symbol
  d: string  // description
  t: string  // option type (C/P)
  r: number  // root
  e: string  // expiry date
  strike: number
  b: number  // bid
  a: number  // ask
  h: number  // high
  l: number  // low
  c: number  // close/last
  ch: number  // change
  pch: number  // percent change
  vol: number  // volume
  oi: number  // open interest
  iv: number  // implied volatility
  delta: number
  gamma: number
  theta: number
  vega: number
  rho: number
}

interface CboeOptionsResponse {
  data: {
    options: CboeOptionContract[]
  }
  message: string
  status: string
}

@Injectable()
export class OptionsFlowService {
  private readonly logger = new Logger(OptionsFlowService.name)
  private readonly baseUrl = 'https://cdn.cboe.com/api/global/delayed_quotes/options'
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
          this.logger.error(`CBOE request failed after ${attempt} attempts: ${axiosErr.message}`)
          throw err
        }
        const delay = this.baseDelay * Math.pow(2, attempt - 1)
        this.logger.warn(`CBOE request failed (attempt ${attempt}), retrying in ${delay}ms`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    throw new Error('Unexpected retry loop exit')
  }

  async fetchOptionsChain(ticker: string): Promise<CboeOptionContract[]> {
    const symbol = ticker.toUpperCase()
    this.logger.log(`Fetching options chain for ${symbol} from CBOE`)

    try {
      const url = `${this.baseUrl}/${symbol}.json`
      const data = await this.fetchWithRetry<CboeOptionsResponse>(url)

      const options = data.data?.options || []
      this.logger.log(`Fetched ${options.length} option contracts for ${symbol}`)
      return options
    } catch (err) {
      this.logger.error(`Failed to fetch options chain for ${symbol}: ${err}`)
      return []
    }
  }

  async saveOptionsSnapshot(ticker: string, contracts: CboeOptionContract[]): Promise<number> {
    let saved = 0

    for (const contract of contracts) {
      try {
        const expiryDate = new Date(contract.e)
        if (isNaN(expiryDate.getTime())) continue

        const optType = contract.t?.toUpperCase() === 'P' ? 'put' : 'call'

        await this.prisma.optionsSnapshot.upsert({
          where: {
            ticker_strike_expiry_type: {
              ticker: ticker.toUpperCase(),
              strike: contract.strike,
              expiry: expiryDate,
              type: optType,
            },
          },
          update: {
            bid: contract.b || null,
            ask: contract.a || null,
            last: contract.c || null,
            volume: contract.vol || null,
            openInterest: contract.oi || null,
            impliedVol: contract.iv || null,
            delta: contract.delta || null,
            gamma: contract.gamma || null,
            theta: contract.theta || null,
            vega: contract.vega || null,
            fetchedAt: new Date(),
          },
          create: {
            ticker: ticker.toUpperCase(),
            strike: contract.strike,
            expiry: expiryDate,
            type: optType,
            bid: contract.b || null,
            ask: contract.a || null,
            last: contract.c || null,
            volume: contract.vol || null,
            openInterest: contract.oi || null,
            impliedVol: contract.iv || null,
            delta: contract.delta || null,
            gamma: contract.gamma || null,
            theta: contract.theta || null,
            vega: contract.vega || null,
          },
        })

        saved++
      } catch (err) {
        this.logger.error(`Failed to save option contract for ${ticker}: ${err}`)
      }
    }

    return saved
  }

  async fetchAndSave(ticker: string): Promise<{ fetched: number; saved: number }> {
    const contracts = await this.fetchOptionsChain(ticker)
    const saved = await this.saveOptionsSnapshot(ticker, contracts)
    return { fetched: contracts.length, saved }
  }

  async getOptionsChain(ticker: string): Promise<any[]> {
    return this.prisma.optionsSnapshot.findMany({
      where: { ticker: ticker.toUpperCase() },
      orderBy: [
        { expiry: 'asc' },
        { strike: 'asc' },
        { type: 'asc' },
      ],
    })
  }

  async getPutCallRatio(ticker?: string): Promise<any[]> {
    const where: Record<string, any> = ticker
      ? { ticker: ticker.toUpperCase() }
      : {}

    const snapshots = await this.prisma.optionsSnapshot.findMany({
      where,
      select: {
        ticker: true,
        type: true,
        volume: true,
        openInterest: true,
      },
    })

    const grouped = new Map<string, { callVol: number; putVol: number; callOI: number; putOI: number }>()

    for (const snap of snapshots) {
      const key = snap.ticker
      if (!grouped.has(key)) {
        grouped.set(key, { callVol: 0, putVol: 0, callOI: 0, putOI: 0 })
      }
      const group = grouped.get(key)!
      if (snap.type === 'call') {
        group.callVol += snap.volume || 0
        group.callOI += snap.openInterest || 0
      } else {
        group.putVol += snap.volume || 0
        group.putOI += snap.openInterest || 0
      }
    }

    return Array.from(grouped.entries()).map(([ticker, data]) => ({
      ticker,
      volumePutCallRatio: data.callVol > 0 ? data.putVol / data.callVol : null,
      openInterestPutCallRatio: data.callOI > 0 ? data.putOI / data.callOI : null,
      callVolume: data.callVol,
      putVolume: data.putVol,
      callOpenInterest: data.callOI,
      putOpenInterest: data.putOI,
    }))
  }

  async calculateMaxPain(ticker: string): Promise<{ ticker: string; maxPain: number; totalPain: number } | null> {
    const snapshots = await this.prisma.optionsSnapshot.findMany({
      where: { ticker: ticker.toUpperCase() },
    })

    if (snapshots.length === 0) return null

    const strikes = [...new Set(snapshots.map(s => s.strike))].sort((a, b) => a - b)
    if (strikes.length === 0) return null

    const groupedByStrike = new Map<number, { callOI: number; putOI: number }>()

    for (const snap of snapshots) {
      if (!groupedByStrike.has(snap.strike)) {
        groupedByStrike.set(snap.strike, { callOI: 0, putOI: 0 })
      }
      const group = groupedByStrike.get(snap.strike)!
      if (snap.type === 'call') {
        group.callOI += snap.openInterest || 0
      } else {
        group.putOI += snap.openInterest || 0
      }
    }

    let maxPain = strikes[0]
    let minTotalPain = Infinity

    for (const strikePrice of strikes) {
      let totalPain = 0

      for (const [s, data] of groupedByStrike) {
        if (s < strikePrice) {
          totalPain += data.callOI * (strikePrice - s)
        } else if (s > strikePrice) {
          totalPain += data.putOI * (s - strikePrice)
        }
      }

      if (totalPain < minTotalPain) {
        minTotalPain = totalPain
        maxPain = strikePrice
      }
    }

    return { ticker: ticker.toUpperCase(), maxPain, totalPain: minTotalPain }
  }

  async getImpliedVolatilitySurface(ticker: string): Promise<any[]> {
    const snapshots = await this.prisma.optionsSnapshot.findMany({
      where: {
        ticker: ticker.toUpperCase(),
        impliedVol: { not: null },
      },
      orderBy: [
        { expiry: 'asc' },
        { strike: 'asc' },
      ],
    })

    return snapshots.map(s => ({
      strike: s.strike,
      expiry: s.expiry,
      type: s.type,
      impliedVol: s.impliedVol,
      delta: s.delta,
    }))
  }
}
