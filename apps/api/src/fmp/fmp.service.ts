import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'

type QueryValue = string | number | boolean | undefined

@Injectable()
export class FmpService {
  private readonly logger = new Logger(FmpService.name)
  private readonly apiKey: string
  private readonly baseUrl = 'https://financialmodelingprep.com'

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('FMP_KEY') || ''
  }

  isConfigured() {
    return Boolean(this.apiKey)
  }

  async getQuote(symbol: string) {
    return this.requestStable('quote', { symbol: symbol.toUpperCase() })
  }

  async getQuoteShort(symbol: string) {
    return this.requestStable('quote-short', { symbol: symbol.toUpperCase() })
  }

  async getRealtimeChart(symbol: string, interval: string, limit?: number) {
    try {
      const intraday = await this.requestStable(`historical-chart/${interval}`, {
        symbol: symbol.toUpperCase(),
        ...(limit ? { limit } : {}),
      })

      if (!Array.isArray(intraday)) return []

      const normalized = intraday
        .map((row: any) => ({
          date: row.date,
          open: Number(row.open ?? row.price ?? row.close ?? 0),
          high: Number(row.high ?? row.price ?? row.close ?? 0),
          low: Number(row.low ?? row.price ?? row.close ?? 0),
          close: Number(row.close ?? row.price ?? 0),
          volume: Number(row.volume ?? 0),
        }))
        .sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime())

      return limit ? normalized.slice(-limit) : normalized
    } catch {
      // Some plans do not include intraday bars. Return best-effort EOD bars
      // with normalized OHLC shape so frontend charts remain functional.
      const eod = await this.requestStable('historical-price-eod/light', {
        symbol: symbol.toUpperCase(),
      })

      if (!Array.isArray(eod)) return []

      const normalized = eod.map((row: any) => ({
        date: row.date,
        open: Number(row.close ?? row.price ?? 0),
        high: Number(row.close ?? row.price ?? 0),
        low: Number(row.close ?? row.price ?? 0),
        close: Number(row.close ?? row.price ?? 0),
        volume: Number(row.volume ?? 0),
      }))
      normalized.sort((left: any, right: any) => new Date(left.date).getTime() - new Date(right.date).getTime())
      return limit ? normalized.slice(-limit) : normalized
    }
  }

  async getEodChart(symbol: string, mode: 'light' | 'full' = 'full', from?: string, to?: string) {
    return this.requestStable(`historical-price-eod/${mode}`, {
      symbol: symbol.toUpperCase(),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    })
  }

  async getBatchExchangeQuote(exchange: string) {
    return this.requestStable('batch-exchange-quote', { exchange: exchange.toUpperCase() })
  }

  async getStockNewsLatest(page = 0, limit = 50) {
    return this.requestStable('news/stock-latest', { page, limit })
  }

  // ── Market movers ──────────────────────────────────────────────────
  async getGainers(): Promise<any[]> {
    try {
      const data = await this.requestStable('biggest-gainers')
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getLosers(): Promise<any[]> {
    try {
      const data = await this.requestStable('biggest-losers')
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getMostActive(): Promise<any[]> {
    try {
      const data = await this.requestStable('most-actives')
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getSectorPerformance(): Promise<any[]> {
    try {
      const data = await this.requestStable('sector-performance')
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  // ── Screener ─────────────────────────────────────────────────────
  async getStockScreener(params: Record<string, QueryValue> = {}): Promise<any[]> {
    try {
      const data = await this.requestStable('stock-screener', params)
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getCompanyScreener(params: Record<string, QueryValue> = {}): Promise<any[]> {
    try {
      const data = await this.requestStable('company-screener', params)
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  // ── Company data ─────────────────────────────────────────────────
  async getCompanyProfile(symbol: string) {
    try {
      return await this.requestStable('profile', { symbol: symbol.toUpperCase() })
    } catch {
      return []
    }
  }

  async getStockPeers(symbol: string) {
    try {
      return await this.requestStable('stock-peers', { symbol: symbol.toUpperCase() })
    } catch {
      return []
    }
  }

  async getStockNews(symbol: string, limit = 20) {
    try {
      const data = await this.requestStable('news/stock', { symbol: symbol.toUpperCase(), limit })
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getOptionsChain(symbol: string) {
    try {
      const data = await this.requestStable('options-chain', { symbol: symbol.toUpperCase() })
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getInsiderTrading(symbol: string) {
    try {
      const data = await this.requestStable('insider-trading', { symbol: symbol.toUpperCase() })
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getAnalystEstimates(symbol: string) {
    try {
      const data = await this.requestStable('analyst-estimates', { symbol: symbol.toUpperCase() })
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getUpgradesDowngrades(symbol: string) {
    try {
      return await this.requestStable('upgrades-downgrades-consensus', { symbol: symbol.toUpperCase() })
    } catch {
      return []
    }
  }

  async getEarningsCalendar(from?: string, to?: string) {
    try {
      const query: Record<string, QueryValue> = {}
      if (from) query.from = from
      if (to) query.to = to
      const data = await this.requestStable('earning-calendar', query)
      return Array.isArray(data) ? data : []
    } catch {
      return []
    }
  }

  async getKeyMetrics(symbol: string) {
    try {
      return await this.requestStable('key-metrics', { symbol: symbol.toUpperCase(), period: 'annual' })
    } catch {
      return []
    }
  }

  async getFinancialGrowth(symbol: string) {
    try {
      return await this.requestStable('financial-growth', { symbol: symbol.toUpperCase() })
    } catch {
      return []
    }
  }

  async proxyStableEndpoint(endpoint: string, query: Record<string, QueryValue> = {}) {
    const clean = this.normalizeEndpoint(endpoint)
    if (!clean) {
      throw new Error('Invalid endpoint. Use stable endpoint paths only.')
    }
    return this.requestStable(clean, query)
  }

  private normalizeEndpoint(endpoint: string): string {
    if (!endpoint) return ''
    const clean = endpoint.trim().replace(/^\/+/, '').replace(/^stable\//, '')
    const illegal = clean.includes('..') || clean.includes('http://') || clean.includes('https://') || clean.includes('?')
    if (illegal) return ''
    return clean
  }

  private async requestStable(endpoint: string, query: Record<string, QueryValue> = {}) {
    if (!this.apiKey) {
      throw new Error('FMP_KEY is not configured on the server')
    }

    const params: Record<string, QueryValue> = {
      ...query,
      apikey: this.apiKey,
    }

    try {
      const { data } = await axios.get(`${this.baseUrl}/stable/${endpoint}`, {
        params,
        timeout: 20000,
      })
      return data
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.logger.warn(`FMP request failed for stable/${endpoint}: ${message}`)
      throw err
    }
  }
}
