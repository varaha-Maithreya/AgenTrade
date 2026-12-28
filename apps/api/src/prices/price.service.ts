import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron } from '@nestjs/schedule'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'
import { scrapeGoogleQuote } from '../ingestion/sources/google-finance.adapter'

// New stable API base — all endpoints after Aug 31 2025
const FMP = 'https://financialmodelingprep.com/stable'

interface DailyCandle {
  date: string // YYYY-MM-DD, exchange-local trading day
  open: number
  high: number
  low: number
  close: number
  volume: number
  changeAmt: number | null
  changePct: number | null
}

export interface HistoryDownloadResult {
  ticker: string
  stored: number
  source: string | null
  from: string | null
  to: string | null
  errors: string[]
}

function easternDateString(epochMs: number): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(epochMs))
}

@Injectable()
export class PriceService {
  private readonly logger = new Logger(PriceService.name)
  private static readonly DAILY_COVERAGE_TOLERANCE_DAYS = 3
  private key: string
  private tickerCache = new Map<string, string>()
  private companyIdCache = new Map<string, string>()

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    this.key = this.config.get('FMP_KEY') || ''
  }

  async ensureTickerExists(ticker: string): Promise<string> {
    const t = ticker.toUpperCase()
    if (this.tickerCache.has(t)) {
      return this.tickerCache.get(t)!
    }

    const existing = await this.prisma.company.findUnique({ where: { ticker: t } })
    if (existing) {
      this.tickerCache.set(t, existing.id)
      return existing.id
    }

    // Upsert sector to avoid race conditions
    const sector = await this.prisma.sector.upsert({
      where: { slug: 'miscellaneous' },
      update: {},
      create: { name: 'Miscellaneous', slug: 'miscellaneous', description: 'Unclassified tickers' },
    })

    try {
      const company = await this.prisma.company.create({
        data: { ticker: t, name: t, sectorId: sector.id, isActive: true },
      })
      this.tickerCache.set(t, company.id)
      return company.id
    } catch (err: any) {
      // Another concurrent call already created it — fetch and return
      if (err?.code === 'P2002') {
        const company = await this.prisma.company.findUnique({ where: { ticker: t } })
        if (company) {
          this.tickerCache.set(t, company.id)
          return company.id
        }
      }
      throw err
    }
  }

  async ensurePriceData(
    ticker: string,
    coverage?: { startDate?: Date; endDate?: Date; interval?: '1d' | '15min' },
  ) {
    const normalizedTicker = ticker.toUpperCase()
    const companyId = await this.ensureTickerExists(normalizedTicker)
    
    const latest = await this.getLatestQuote(normalizedTicker)
    const fifteenMinsAgo = new Date(Date.now() - 1 * 60 * 1000)
    
    if (!latest || latest.fetchedAt < fifteenMinsAgo) {
      await this.fetchSingleQuote(companyId, normalizedTicker)
    }

    const interval = coverage?.interval ?? '1d'
    if (interval !== '1d') {
      return
    }

    const historyCount = await this.prisma.priceHistory.count({ where: { ticker: normalizedTicker, interval: '1d' } })
    const hasCoverage = coverage?.startDate || coverage?.endDate
      ? await this.hasDailyCoverage(normalizedTicker, coverage.startDate, coverage.endDate)
      : true

    if (historyCount < 30 || !hasCoverage) {
      await this.fetchDailyHistory(companyId, normalizedTicker, {
        from: coverage?.startDate,
        to: coverage?.endDate && coverage.endDate < new Date() ? coverage.endDate : undefined,
      })
    }
  }

  async fetchSingleQuote(companyId: string, ticker: string) {
    try {
      let quote: any = null
      let fmpError = false
      if (this.key) {
        try {
          const { data } = await axios.get(`https://financialmodelingprep.com/api/v3/quote/${ticker}`, {
            params:  { apikey: this.key },
            timeout: 8000,
          })
          quote = Array.isArray(data) ? data[0] : data
        } catch (err: any) {
          this.logger.warn(`FMP quote failed for ${ticker}: ${err.message}`)
          fmpError = true
        }
      }

      if (!quote || !quote.price || fmpError || !this.key) {
        const gQuote = await scrapeGoogleQuote(ticker)
        if (gQuote) {
          await this.prisma.stockQuote.create({
            data: {
              companyId, ticker,
              price:        gQuote.price,
              open:         gQuote.price,
              high:         gQuote.price,
              low:          gQuote.price,
              prevClose:    gQuote.price - gQuote.change,
              change:       gQuote.change,
              changePct:    gQuote.changePercent,
              source:       'google_finance',
              isMarketOpen: true,
            },
          })
          return
        }
        return
      }

      const prevClose = quote.previousClose || quote.price
      const rawChangePct = quote.changesPercentage
      const derivedChangePct = (rawChangePct != null && rawChangePct !== 0)
        ? rawChangePct
        : (prevClose && prevClose !== 0 ? ((quote.price - prevClose) / prevClose) * 100 : 0)
      await this.prisma.stockQuote.create({
        data: {
          companyId, ticker,
          price:        quote.price,
          open:         quote.open         || quote.price,
          high:         quote.dayHigh      || quote.price,
          low:          quote.dayLow       || quote.price,
          prevClose,
          change:       quote.change        || 0,
          changePct:    derivedChangePct,
          volume:       quote.volume        || null,
          avgVolume:    quote.avgVolume      || null,
          marketCap:    quote.marketCap      || null,
          week52High:   quote.yearHigh       || null,
          week52Low:    quote.yearLow        || null,
          preMarketPrice:  quote.preMarketPrice  || null,
          afterHoursPrice: quote.afterHoursPrice || null,
          isExtendedHours: Boolean(quote.isPreMarket || quote.isPostMarket),
          source:       'fmp',
          isMarketOpen: true,
        },
      })
    } catch (err: any) {
      this.logger.warn(`Single quote failed for ${ticker}: ${err.message}`)
    }
  }

  @Cron('*/15 9-16 * * 1-5')
  async refreshLiveQuotes() {
    this.logger.log('Refreshing live quotes via FMP with fallback...')
    const companies = await this.prisma.company.findMany({
      where:  { isActive: true },
      select: { id: true, ticker: true },
    })

    let succeeded = 0
    let fallbacks = 0

    const batchSize = 50
    for (let i = 0; i < companies.length; i += batchSize) {
      const batch = companies.slice(i, i + batchSize)
      const tickers = batch.map(c => c.ticker).join(',')

      let fmpQuotes: any[] = []
      try {
        if (this.key) {
          const { data } = await axios.get(`https://financialmodelingprep.com/api/v3/quote/${tickers}`, {
            params:  { apikey: this.key },
            timeout: 10000,
          })
          fmpQuotes = Array.isArray(data) ? data : (data ? [data] : [])
        }
      } catch (fmpErr) {
        this.logger.warn(`FMP batch quote failure: ${(fmpErr as any).message}`)
      }

      const quoteMap = new Map(fmpQuotes.map(q => [q.symbol?.toUpperCase(), q]))

      const insertData: any[] = []

      for (const company of batch) {
        let quote = quoteMap.get(company.ticker.toUpperCase())
        let source = 'fmp'

        if (!quote || !quote.price) {
          try {
            const gQuote = await scrapeGoogleQuote(company.ticker)
            if (gQuote) {
              quote = {
                price: gQuote.price,
                change: gQuote.change,
                changesPercentage: gQuote.changePercent,
                open: gQuote.price,
                dayHigh: gQuote.price,
                dayLow: gQuote.price,
                previousClose: gQuote.price - gQuote.change,
              }
              source = 'google_finance'
              fallbacks++
            }
          } catch (err: any) {
            this.logger.warn(`Fallback quote failure for ${company.ticker}: ${err.message}`)
          }
        }

        if (!quote || !quote.price) continue

        const prevClose = quote.previousClose || quote.price
        const rawChangePct = quote.changesPercentage
        const derivedChangePct = (rawChangePct != null && rawChangePct !== 0)
          ? rawChangePct
          : (prevClose && prevClose !== 0 ? ((quote.price - prevClose) / prevClose) * 100 : 0)

        insertData.push({
          companyId:       company.id,
          ticker:          company.ticker,
          price:           quote.price,
          open:            quote.open         || quote.price,
          high:            quote.dayHigh      || quote.price,
          low:             quote.dayLow       || quote.price,
          prevClose:       prevClose,
          change:          quote.change        || 0,
          changePct:       derivedChangePct,
          volume:          quote.volume        || null,
          avgVolume:       quote.avgVolume      || null,
          marketCap:       quote.marketCap      || null,
          week52High:      quote.yearHigh       || null,
          week52Low:       quote.yearLow        || null,
          preMarketPrice:  quote.preMarketPrice  || null,
          afterHoursPrice: quote.afterHoursPrice || null,
          isExtendedHours: Boolean(quote.isPreMarket || quote.isPostMarket),
          source:          source,
          isMarketOpen:    true,
        })
      }

      if (insertData.length > 0) {
        try {
          await this.prisma.stockQuote.createMany({
            data: insertData,
            skipDuplicates: true
          })
          succeeded += insertData.length
        } catch (err: any) {
          this.logger.warn(`Batch insert failure: ${err.message}`)
        }
      }

      // Delay briefly to avoid hitting rate limits when paginating many batches
      if (i + batchSize < companies.length) {
        await new Promise(r => setTimeout(r, 200))
      }
    }

    this.logger.log(`Quotes refreshed — ${succeeded}/${companies.length} (Fallbacks: ${fallbacks})`)
  }

  @Cron('0 18 * * 1-5')
  async refreshPriceHistory() {
    this.logger.log('Refreshing daily price history...')
    const companies = await this.prisma.company.findMany({
      where:  { isActive: true },
      select: { id: true, ticker: true },
    })

    const batchSize = 5;
    for (let i = 0; i < companies.length; i += batchSize) {
      const batch = companies.slice(i, i + batchSize);
      await Promise.all(batch.map(company => this.fetchDailyHistory(company.id, company.ticker)));
      await new Promise(r => setTimeout(r, 300));
    }
  }

  /**
   * Download daily OHLCV history and store it. Tries every configured source
   * (Massive, FMP, then yfinance through the NLP service) and keeps the one
   * that reaches furthest back, stopping early once a source covers `from`.
   * Never throws; returns a summary with `stored: 0` and the per-source errors
   * when nothing could be fetched.
   */
  async fetchDailyHistory(
    companyId: string,
    ticker: string,
    options: { from?: Date; to?: Date } = {},
  ): Promise<HistoryDownloadResult> {
    const to = options.to ?? new Date()
    const from = options.from ?? this.shiftUtcDays(to, -400)
    const fromStr = from.toISOString().slice(0, 10)
    const toStr = to.toISOString().slice(0, 10)
    const errors: string[] = []
    let best: { source: string; candles: DailyCandle[] } | null = null

    const sources: Array<{ name: string; enabled: boolean; fetch: () => Promise<DailyCandle[]> }> = [
      { name: 'massive', enabled: Boolean(this.config.get('MASSIVE_API_KEY')), fetch: () => this.fetchMassiveCandles(ticker, fromStr, toStr) },
      { name: 'fmp', enabled: Boolean(this.key), fetch: () => this.fetchFmpCandles(ticker, fromStr, toStr) },
      { name: 'yfinance', enabled: true, fetch: () => this.fetchYfinanceCandles(ticker, fromStr, toStr) },
    ]

    for (const source of sources) {
      if (!source.enabled) continue
      try {
        const candles = (await source.fetch())
          .filter(c => c.close > 0 && c.date >= fromStr && c.date <= toStr)
          .sort((a, b) => a.date.localeCompare(b.date))
        if (candles.length === 0) {
          errors.push(`${source.name}: no data`)
          continue
        }
        if (!best || candles[0].date < best.candles[0].date) {
          best = { source: source.name, candles }
        }
        // Covers the requested start (allowing for weekends and holidays)
        if (this.daysBetweenIso(fromStr, candles[0].date) <= 5) break
      } catch (err: any) {
        errors.push(`${source.name}: ${err?.message ?? err}`)
        this.logger.warn(`History source ${source.name} failed for ${ticker}: ${err?.message ?? err}`)
      }
    }

    if (!best) {
      this.logger.error(`Complete history failure for ${ticker}: ${errors.join('; ')}`)
      return { ticker, stored: 0, source: null, from: null, to: null, errors }
    }

    await this.removeMisalignedDailyRows(ticker)
    await this.storeHistory(companyId, ticker, best.candles.map(c => ({ ...c, source: best!.source })))
    return {
      ticker,
      stored: best.candles.length,
      source: best.source,
      from: best.candles[0].date,
      to: best.candles[best.candles.length - 1].date,
      errors,
    }
  }

  /** Download `years` of daily history for a ticker, creating the company row if needed. */
  async downloadHistory(ticker: string, years = 10): Promise<HistoryDownloadResult> {
    const t = ticker.toUpperCase().trim()
    const safeYears = Math.min(Math.max(Number(years) || 10, 1), 30)
    const companyId = await this.ensureTickerExists(t)
    const to = new Date()
    const from = new Date(Date.UTC(to.getUTCFullYear() - safeYears, to.getUTCMonth(), to.getUTCDate()))
    return this.fetchDailyHistory(companyId, t, { from, to })
  }

  /** Download history for several tickers one after another (providers rate-limit parallel calls). */
  async downloadHistoryMany(tickers: string[], years = 10): Promise<HistoryDownloadResult[]> {
    const unique = [...new Set(tickers.map(t => String(t).toUpperCase().trim()).filter(Boolean))]
    const results: HistoryDownloadResult[] = []
    for (const t of unique) {
      try {
        results.push(await this.downloadHistory(t, years))
      } catch (err: any) {
        results.push({ ticker: t, stored: 0, source: null, from: null, to: null, errors: [err?.message ?? String(err)] })
      }
    }
    return results
  }

  /** Stored daily bars as CSV, oldest first. */
  async exportHistoryCsv(ticker: string, from?: Date, to?: Date): Promise<string> {
    const rows = await this.prisma.priceHistory.findMany({
      where: {
        ticker: ticker.toUpperCase(),
        interval: '1d',
        ...(from || to ? { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      },
      orderBy: { date: 'asc' },
      select: { date: true, open: true, high: true, low: true, close: true, volume: true, source: true },
    })
    const lines = ['date,open,high,low,close,volume,source']
    for (const r of rows) {
      lines.push([r.date.toISOString().slice(0, 10), r.open, r.high, r.low, r.close, r.volume, r.source].join(','))
    }
    return lines.join('\n') + '\n'
  }

  private async fetchMassiveCandles(ticker: string, from: string, to: string): Promise<DailyCandle[]> {
    const massiveKey = this.config.get('MASSIVE_API_KEY')
    const url = `https://api.massive.com/v2/aggs/ticker/${encodeURIComponent(ticker)}/range/1/day/${from}/${to}`
    const { data } = await axios.get(url, {
      params: { adjusted: true, sort: 'asc', limit: 50000, apiKey: massiveKey },
      timeout: 30000,
    })
    // Massive bars: t = epoch ms at the start of the session in US/Eastern
    return (data?.results ?? []).map((d: any) => ({
      date: easternDateString(d.t),
      open: d.o, high: d.h, low: d.l, close: d.c, volume: d.v ?? 0,
      changeAmt: null, changePct: null,
    }))
  }

  private async fetchFmpCandles(ticker: string, from: string, to: string): Promise<DailyCandle[]> {
    const { data } = await axios.get(`${FMP}/historical-price-eod/full`, {
      params: { symbol: ticker, from, to, apikey: this.key },
      timeout: 30000,
    })
    const rows = Array.isArray(data) ? data : data?.historical ?? []
    return rows.map((d: any) => ({
      date: String(d.date).slice(0, 10),
      open: d.open ?? d.close ?? 0,
      high: d.high ?? d.close ?? 0,
      low: d.low ?? d.close ?? 0,
      close: d.close ?? 0,
      volume: d.volume ?? 0,
      changeAmt: d.change ?? null,
      changePct: d.changePercent ?? null,
    }))
  }

  private async fetchYfinanceCandles(ticker: string, from: string, to: string): Promise<DailyCandle[]> {
    const nlpUrl = this.config.get('NLP_SERVICE_URL') || 'http://localhost:8000'
    const { data } = await axios.get(`${nlpUrl}/history/${encodeURIComponent(ticker)}`, {
      params: { start: from, end: to },
      timeout: 60000,
    })
    if (data?.error) throw new Error(data.error)
    return (data?.history ?? []).map((d: any) => ({
      date: String(d.date).slice(0, 10),
      open: d.open, high: d.high, low: d.low, close: d.close, volume: d.volume ?? 0,
      changeAmt: null, changePct: null,
    }))
  }

  /**
   * Older Massive downloads stored daily bars at 04:00/05:00 UTC instead of
   * midnight, so the same trading day could appear twice next to FMP/yfinance
   * rows. Daily bars are always stored at UTC midnight now; drop the others.
   */
  private async removeMisalignedDailyRows(ticker: string) {
    try {
      const removed = await this.prisma.$executeRaw`
        DELETE FROM "PriceHistory"
        WHERE "ticker" = ${ticker} AND "interval" = '1d' AND "date" <> date_trunc('day', "date")`
      if (removed > 0) this.logger.log(`${ticker}: removed ${removed} misaligned daily rows`)
    } catch (err: any) {
      this.logger.warn(`Could not clean misaligned rows for ${ticker}: ${err?.message ?? err}`)
    }
  }

  private daysBetweenIso(a: string, b: string): number {
    return Math.abs(Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000
  }

  private async hasDailyCoverage(ticker: string, startDate?: Date, endDate?: Date): Promise<boolean> {
    if (!startDate && !endDate) {
      return true
    }

    const tolerance = PriceService.DAILY_COVERAGE_TOLERANCE_DAYS
    const boundaryChecks = [
      startDate ? this.hasDailyBoundaryNear(ticker, startDate, tolerance) : Promise.resolve(true),
      endDate ? this.hasDailyBoundaryNear(ticker, endDate, tolerance) : Promise.resolve(true),
    ]

    const [hasStart, hasEnd] = await Promise.all(boundaryChecks)
    return hasStart && hasEnd
  }

  private async hasDailyBoundaryNear(ticker: string, targetDate: Date, toleranceDays: number): Promise<boolean> {
    const lowerBound = this.shiftUtcDays(this.startOfUtcDay(targetDate), -toleranceDays)
    const upperBound = this.shiftUtcDays(this.endOfUtcDay(targetDate), toleranceDays)

    const nearby = await this.prisma.priceHistory.findFirst({
      where: {
        ticker,
        interval: '1d',
        date: { gte: lowerBound, lte: upperBound },
      },
      orderBy: { date: 'asc' },
      select: { id: true },
    })

    return Boolean(nearby)
  }

  private startOfUtcDay(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0))
  }

  private endOfUtcDay(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999))
  }

  private shiftUtcDays(date: Date, days: number): Date {
    const shifted = new Date(date)
    shifted.setUTCDate(shifted.getUTCDate() + days)
    return shifted
  }

  private async storeHistory(companyId: string, ticker: string, candles: any[]) {
    const CHUNK = 200
    for (let i = 0; i < candles.length; i += CHUNK) {
      const chunk = candles.slice(i, i + CHUNK)
      await this.prisma.$transaction(chunk.map(day => {
        const date = new Date(`${String(day.date).slice(0, 10)}T00:00:00.000Z`)
        const values = {
          open:      day.open,
          high:      day.high,
          low:       day.low,
          close:     day.close,
          volume:    day.volume,
          changeAmt: day.changeAmt ?? null,
          changePct: day.changePct ?? null,
          source:    day.source,
        }
        return this.prisma.priceHistory.upsert({
          where:  { ticker_date_interval: { ticker, date, interval: '1d' } },
          create: { companyId, ticker, interval: '1d', date, ...values },
          update: values,
        })
      }))
    }
    this.logger.log(`${ticker}: ${candles.length} days stored from ${candles[0]?.source}`)
  }

  async fetchIntraday(ticker: string) {
    const today = new Date().toISOString().split('T')[0]
    try {
      const { data } = await axios.get(`${FMP}/historical-chart/15min`, {
        params: { symbol: ticker, from: today, apikey: this.key },
        timeout: 10000,
      })

      if (!data || data.length === 0) return
      const companyId = await this.getCompanyId(ticker)

      for (const candle of data.slice(0, 30)) {
        await this.prisma.priceHistory.upsert({
          where: {
            ticker_date_interval: { ticker, date: new Date(candle.date), interval: '15min' },
          },
          create: {
            companyId, ticker,
            interval:  '15min',
            date:      new Date(candle.date),
            open:      candle.open,
            high:      candle.high,
            low:       candle.low,
            close:     candle.close,
            volume:    candle.volume,
            changeAmt: candle.close - candle.open,
            changePct: ((candle.close - candle.open) / candle.open) * 100,
            source:    'fmp',
          },
          update: {
            open: candle.open, high: candle.high, low: candle.low, close: candle.close, volume: candle.volume,
          },
        })
      }
    } catch (e) {}
  }

  async runMlPrediction(data: any[]) {
    const nlpUrl = this.config.get('NLP_SERVICE_URL') || 'http://localhost:8000'
    try {
      this.logger.log(`Calling ML prediction endpoint at ${nlpUrl}/ml-predict`)
      const res = await axios.post(`${nlpUrl}/ml-predict`, { data }, { timeout: 15000 })
      return res.data
    } catch (err: any) {
      this.logger.error(`ML Prediction call failed: ${err.message}`)
      throw err
    }
  }
  /** Kept for the chat tool and older clients: two years of daily history. */
  async fetchMassiveHistory(ticker: string) {
    return this.downloadHistory(ticker, 2)
  }

  async getLatestQuote(ticker: string) {
    return this.prisma.stockQuote.findFirst({
      where:   { ticker },
      orderBy: { fetchedAt: 'desc' },
    })
  }

  async getPriceHistory(ticker: string, days = 30, interval = '1d') {
    return this.prisma.priceHistory.findMany({
      where:   { ticker, interval },
      orderBy: { date: 'desc' },
      take:    days,
    })
  }

  private async getCompanyId(ticker: string): Promise<string> {
    if (this.companyIdCache.has(ticker)) {
      return this.companyIdCache.get(ticker) as string
    }
    const c = await this.prisma.company.findUnique({
      where:  { ticker },
      select: { id: true },
    })
    const id = c?.id || ''
    if (id) {
      this.companyIdCache.set(ticker, id)
    }
    return id
  }
}
