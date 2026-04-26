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

  /**
   * Fetch live quotes for multiple symbols in parallel.
   * Uses individual stable/quote calls (the only plan-safe batch approach).
   * Silently drops any failed or empty results.
   */
  async getQuotesParallel(symbols: string[]): Promise<Array<{
    ticker: string; name: string; price: number; changePct: number; marketCap: number
  }>> {
    const results = await Promise.allSettled(
      symbols.map(s => this.requestStable('quote', { symbol: s.toUpperCase() })),
    )
    return results
      .map((r, i) => ({ sym: symbols[i], r }))
      .filter(({ r }) => r.status === 'fulfilled')
      .map(({ sym, r }) => {
        const raw = (r as PromiseFulfilledResult<any>).value
        const q = Array.isArray(raw) ? raw[0] : raw
        if (!q || !q.symbol) return null
        return {
          ticker: String(q.symbol ?? sym).toUpperCase(),
          name: String(q.name ?? sym),
          price: Number(q.price ?? 0),
          changePct: Number(q.changePercentage ?? q.changesPercentage ?? 0),
          marketCap: Number(q.marketCap ?? 0),
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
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

  /**
   * Fetch live quotes for a set of tickers using exchange batch endpoints.
   * Makes exactly 2 upstream calls (NYSE + NASDAQ) regardless of how many tickers
   * are requested, then filters the results to the requested set.
   * Falls back to individual parallel calls only if batch calls fail entirely.
   */
  async getQuotesForTickers(tickers: string[]): Promise<Array<{
    ticker: string; name: string; price: number; changePct: number; marketCap: number
  }>> {
    if (tickers.length === 0) return []
    const set = new Set(tickers.map(t => t.toUpperCase()))

    const parse = (raw: any): { ticker: string; name: string; price: number; changePct: number; marketCap: number } | null => {
      const sym = String(raw?.symbol ?? '').toUpperCase()
      if (!sym || !set.has(sym)) return null
      return {
        ticker: sym,
        name: String(raw.name ?? sym),
        price: Number(raw.price ?? 0),
        changePct: Number(raw.changesPercentage ?? raw.changePercentage ?? 0),
        marketCap: Number(raw.marketCap ?? 0),
      }
    }

    // Fetch NYSE and NASDAQ batch quotes in parallel — 2 calls total
    const [nyse, nasdaq] = await Promise.all([
      this.requestStable('batch-exchange-quote', { exchange: 'NYSE' }).catch(() => []),
      this.requestStable('batch-exchange-quote', { exchange: 'NASDAQ' }).catch(() => []),
    ])

    const results: Array<{ ticker: string; name: string; price: number; changePct: number; marketCap: number }> = []
    const seen = new Set<string>()

    for (const raw of [...(Array.isArray(nyse) ? nyse : []), ...(Array.isArray(nasdaq) ? nasdaq : [])]) {
      const parsed = parse(raw)
      if (parsed && !seen.has(parsed.ticker)) {
        seen.add(parsed.ticker)
        results.push(parsed)
      }
    }

    // If batch calls returned nothing at all, fall back to individual calls
    if (results.length === 0 && tickers.length > 0) {
      return this.getQuotesParallel(tickers)
    }

    return results
  }

  /**
   * Fetch full quotes (with yearHigh, yearLow, priceAvg50, priceAvg200) for a
   * small list of tickers in parallel. Use for enrichment only — not for large lists.
   * Returns a map of ticker → quote object.
   */
  async getFullQuotesMap(tickers: string[]): Promise<Map<string, any>> {
    if (tickers.length === 0) return new Map()
    const results = await Promise.allSettled(
      tickers.map(s => this.requestStable('quote', { symbol: s.toUpperCase() }))
    )
    const map = new Map<string, any>()
    for (let i = 0; i < tickers.length; i++) {
      const r = results[i]
      if (r.status !== 'fulfilled') continue
      const raw = Array.isArray(r.value) ? r.value[0] : r.value
      if (raw?.symbol) map.set(String(raw.symbol).toUpperCase(), raw)
    }
    return map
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
    // `sector-performance` doesn't exist in the stable API — delegate to the snapshot method
    return this.getSectorPerformanceSnapshot()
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
      const data = await this.requestStable('news/stock', { symbols: symbol.toUpperCase(), limit })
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
      const data = await this.requestStable('insider-trading/search', { symbol: symbol.toUpperCase() })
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
      const data = await this.requestStable('earnings-calendar', query)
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

  // ── Financial statements ─────────────────────────────────────────
  async getIncomeStatement(symbol: string, period: 'annual' | 'quarter' = 'annual', limit = 5) {
    try {
      return await this.requestStable('income-statement', { symbol: symbol.toUpperCase(), period, limit })
    } catch {
      return []
    }
  }

  async getBalanceSheet(symbol: string, period: 'annual' | 'quarter' = 'annual', limit = 5) {
    try {
      return await this.requestStable('balance-sheet-statement', { symbol: symbol.toUpperCase(), period, limit })
    } catch {
      return []
    }
  }

  async getCashFlowStatement(symbol: string, period: 'annual' | 'quarter' = 'annual', limit = 5) {
    try {
      return await this.requestStable('cash-flow-statement', { symbol: symbol.toUpperCase(), period, limit })
    } catch {
      return []
    }
  }

  // ── Technical indicators ─────────────────────────────────────────
  async getTechnicalIndicators(symbol: string, type: string, period = 14) {
    try {
      // FMP stable TI endpoints: technical-indicators/{sma|ema|rsi|macd|adx|williams|wma|dema|tema|standarddeviation}
      const indicator = type.toLowerCase().replace(/-/g, '')
      return await this.requestStable(`technical-indicators/${indicator}`, {
        symbol: symbol.toUpperCase(),
        periodLength: period,
        timeframe: '1day',
      })
    } catch {
      return []
    }
  }

  // ── Valuation & targets ──────────────────────────────────────────
  async getDcfValuation(symbol: string) {
    try {
      return await this.requestStable('discounted-cash-flow', { symbol: symbol.toUpperCase() })
    } catch {
      return null
    }
  }

  async getAnalystPriceTargets(symbol: string) {
    try {
      return await this.requestStable('price-target-summary', { symbol: symbol.toUpperCase() })
    } catch {
      return []
    }
  }

  // ── Dividends & earnings ─────────────────────────────────────────
  async getDividendHistory(symbol: string) {
    try {
      return await this.requestStable('dividends', { symbol: symbol.toUpperCase() })
    } catch {
      return []
    }
  }

  async getHistoricalEarnings(symbol: string, limit = 10) {
    try {
      return await this.requestStable('earnings', { symbol: symbol.toUpperCase(), limit })
    } catch {
      return []
    }
  }

  // ── SEC filings & ownership ──────────────────────────────────────
  async getSecFilings(symbol: string, limit = 10) {
    try {
      return await this.requestStable('sec-filings-search/symbol', { symbol: symbol.toUpperCase(), limit })
    } catch {
      return []
    }
  }

  async getInstitutionalOwnership(symbol: string) {
    try {
      // Positions summary: how many institutions hold, shares held, % ownership
      const now = new Date()
      const quarter = Math.ceil((now.getMonth() + 1) / 3)
      const year = now.getFullYear()
      return await this.requestStable('institutional-ownership/symbol-positions-summary', {
        symbol: symbol.toUpperCase(),
        year,
        quarter,
      })
    } catch {
      return []
    }
  }

  // ── Extended hours quote ─────────────────────────────────────────
  async getExtendedHoursQuote(symbol: string) {
    try {
      return await this.requestStable('aftermarket-quote', { symbol: symbol.toUpperCase() })
    } catch {
      return null
    }
  }

  /**
   * Fetch S&P 500 constituent list from FMP.
   * Result is cached in-process (refreshes every 24 h) so parallel sector
   * requests only trigger one upstream call.
   * Each item: { symbol, name, sector, subSector, headQuarter, founded, ... }
   */
  private sp500Cache: { data: any[]; fetchedAt: number } | null = null

  async getSp500Constituents(): Promise<any[]> {
    const TTL = 24 * 60 * 60 * 1000 // 24 hours
    if (this.sp500Cache && Date.now() - this.sp500Cache.fetchedAt < TTL) {
      return this.sp500Cache.data
    }
    try {
      const raw = await this.requestStable('sp500-constituent')
      const data = Array.isArray(raw) ? raw : []
      this.sp500Cache = { data, fetchedAt: Date.now() }
      return data
    } catch {
      return this.sp500Cache?.data ?? []
    }
  }

  /**
   * Sector performance snapshot — returns averageChange for every sector in ONE call.
   * Tries today's date, falls back to yesterday if no data returned.
   */
  async getSectorPerformanceSnapshot(date?: string): Promise<Array<{ date: string; sector: string; exchange: string; averageChange: number }>> {
    const tryDate = async (d: string) => {
      try {
        const data = await this.requestStable('sector-performance-snapshot', { date: d })
        return Array.isArray(data) ? data as any[] : []
      } catch {
        return []
      }
    }
    const iso = (d: Date) => d.toISOString().split('T')[0]
    const today = date ?? iso(new Date())
    let result = await tryDate(today)
    if (result.length === 0) {
      const yesterday = iso(new Date(Date.now() - 24 * 60 * 60 * 1000))
      result = await tryDate(yesterday)
    }
    if (result.length === 0) {
      const twoDaysAgo = iso(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000))
      result = await tryDate(twoDaysAgo)
    }
    return result.map((r: any) => ({
      date: String(r.date ?? ''),
      sector: String(r.sector ?? ''),
      exchange: String(r.exchange ?? ''),
      averageChange: Number(r.averageChange ?? 0),
    }))
  }

  /**
   * Sector P/E snapshot — returns P/E ratio for every sector in ONE call.
   * Tries today's date, falls back to yesterday/two-days-ago if no data.
   */
  async getSectorPeSnapshot(date?: string): Promise<Array<{ date: string; sector: string; exchange: string; pe: number }>> {
    const tryDate = async (d: string) => {
      try {
        const data = await this.requestStable('sector-pe-snapshot', { date: d })
        return Array.isArray(data) ? data as any[] : []
      } catch {
        return []
      }
    }
    const iso = (d: Date) => d.toISOString().split('T')[0]
    const today = date ?? iso(new Date())
    let result = await tryDate(today)
    if (result.length === 0) result = await tryDate(iso(new Date(Date.now() - 24 * 60 * 60 * 1000)))
    if (result.length === 0) result = await tryDate(iso(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)))
    return result.map((r: any) => ({
      date: String(r.date ?? ''),
      sector: String(r.sector ?? ''),
      exchange: String(r.exchange ?? ''),
      pe: Number(r.pe ?? 0),
    }))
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
