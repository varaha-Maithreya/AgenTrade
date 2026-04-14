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
      return await this.requestStable(`historical-chart/${interval}`, {
        symbol: symbol.toUpperCase(),
        ...(limit ? { limit } : {}),
      })
    } catch {
      // Some plans do not include intraday bars. Return best-effort EOD bars
      // with normalized OHLC shape so frontend charts remain functional.
      const eod = await this.requestStable('historical-price-eod/light', {
        symbol: symbol.toUpperCase(),
      })

      if (!Array.isArray(eod)) return []

      const trimmed = limit ? eod.slice(0, limit) : eod
      return trimmed.map((row: any) => ({
        date: row.date,
        open: Number(row.close ?? row.price ?? 0),
        high: Number(row.close ?? row.price ?? 0),
        low: Number(row.close ?? row.price ?? 0),
        close: Number(row.close ?? row.price ?? 0),
        volume: Number(row.volume ?? 0),
      }))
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
