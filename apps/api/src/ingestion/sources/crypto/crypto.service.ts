import { Injectable, Logger } from '@nestjs/common'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'

interface CoinGeckoMarketData {
  id: string
  symbol: string
  name: string
  current_price: number
  market_cap: number
  total_volume: number
  price_change_percentage_24h: number
  price_change_percentage_7d_in_currency?: number
  ath: number
  ath_date: string
  last_updated: string
}

@Injectable()
export class CryptoService {
  private readonly logger = new Logger(CryptoService.name)
  private readonly baseUrl = 'https://api.coingecko.com/api/v3'
  private readonly maxRetries = 3
  private readonly baseDelay = 1000

  constructor(private prisma: PrismaService) {}

  private async fetchWithRetry<T>(url: string, params?: Record<string, any>): Promise<T> {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const { data } = await axios.get<T>(url, {
          params,
          timeout: 20000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'application/json',
          },
        })
        return data
      } catch (err) {
        const axiosErr = err as AxiosError
        if (attempt === this.maxRetries) {
          this.logger.error(`CoinGecko request failed after ${attempt} attempts: ${axiosErr.message}`)
          throw err
        }
        const delay = this.baseDelay * Math.pow(2, attempt - 1)
        this.logger.warn(`CoinGecko request failed (attempt ${attempt}), retrying in ${delay}ms`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    throw new Error('Unexpected retry loop exit')
  }

  async fetchTopCryptos(limit = 50): Promise<CoinGeckoMarketData[]> {
    this.logger.log(`Fetching top ${limit} crypto prices from CoinGecko`)

    try {
      const params = {
        vs_currency: 'usd',
        order: 'market_cap_desc',
        per_page: limit,
        page: 1,
        sparkline: false,
        price_change_percentage: '24h,7d',
      }

      const data = await this.fetchWithRetry<CoinGeckoMarketData[]>(
        `${this.baseUrl}/coins/markets`,
        params,
      )

      this.logger.log(`Fetched ${data.length} crypto prices`)
      return data
    } catch (err) {
      this.logger.error(`Failed to fetch crypto prices: ${err}`)
      return []
    }
  }

  async fetchCryptoHistory(coinId: string, days = 30): Promise<Array<{ timestamp: number; price: number }>> {
    this.logger.log(`Fetching ${days}d price history for ${coinId}`)

    try {
      const params = {
        vs_currency: 'usd',
        days,
        interval: 'daily',
      }

      const data = await this.fetchWithRetry<Array<[number, number]>>(
        `${this.baseUrl}/coins/${coinId}/market_chart`,
        params,
      )

      return data.map(([timestamp, price]) => ({ timestamp, price }))
    } catch (err) {
      this.logger.error(`Failed to fetch history for ${coinId}: ${err}`)
      return []
    }
  }

  async saveCryptoPrices(coins: CoinGeckoMarketData[]): Promise<number> {
    let saved = 0

    for (const coin of coins) {
      try {
        const athDate = coin.ath_date ? new Date(coin.ath_date) : null

        await this.prisma.cryptoPrice.create({
          data: {
            coinId: coin.id,
            symbol: coin.symbol.toUpperCase(),
            name: coin.name,
            price: coin.current_price,
            marketCap: coin.market_cap || null,
            volume24h: coin.total_volume || null,
            priceChange24h: coin.price_change_percentage_24h || null,
            priceChange7d: coin.price_change_percentage_7d_in_currency || null,
            ath: coin.ath || null,
            athDate,
          },
        })

        saved++
      } catch (err) {
        this.logger.error(`Failed to save crypto price for ${coin.id}: ${err}`)
      }
    }

    return saved
  }

  async fetchAndSave(limit = 50): Promise<{ fetched: number; saved: number }> {
    const coins = await this.fetchTopCryptos(limit)
    const saved = await this.saveCryptoPrices(coins)
    return { fetched: coins.length, saved }
  }

  async getLatestPrices(): Promise<any[]> {
    const subquery = this.prisma.cryptoPrice.groupBy({
      by: ['coinId'],
      _max: { fetchedAt: true },
    })

    const latest = await this.prisma.$queryRaw<any[]>`
      SELECT cp.* FROM "CryptoPrice" cp
      INNER JOIN (
        SELECT "coinId", MAX("fetchedAt") as "maxFetched"
        FROM "CryptoPrice"
        GROUP BY "coinId"
      ) latest
      ON cp."coinId" = latest."coinId" AND cp."fetchedAt" = latest."maxFetched"
      ORDER BY cp."marketCap" DESC
    `

    return latest
  }

  async getPriceHistory(coinId: string, limit = 100): Promise<any[]> {
    return this.prisma.cryptoPrice.findMany({
      where: { coinId },
      orderBy: { fetchedAt: 'desc' },
      take: limit,
    })
  }

  async getTopMovers(limit = 10): Promise<{ gainers: any[]; losers: any[] }> {
    const prices = await this.getLatestPrices()

    const withChange = prices.filter(p => p.priceChange24h !== null)

    const gainers = [...withChange]
      .sort((a, b) => (b.priceChange24h || 0) - (a.priceChange24h || 0))
      .slice(0, limit)

    const losers = [...withChange]
      .sort((a, b) => (a.priceChange24h || 0) - (b.priceChange24h || 0))
      .slice(0, limit)

    return { gainers, losers }
  }
}
