import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron } from '@nestjs/schedule'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'
import { scrapeGoogleQuote } from '../ingestion/sources/google-finance.adapter'

// New stable API base — all endpoints after Aug 31 2025
const FMP = 'https://financialmodelingprep.com/stable'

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
      await this.fetchDailyHistory(companyId, normalizedTicker)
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

  async fetchDailyHistory(companyId: string, ticker: string) {
    try {
      try {
        const { data: fmpData } = await axios.get(`${FMP}/historical-price-eod/full`, {
          params: { symbol: ticker, apikey: this.key },
          timeout: 15000,
        })

        const rows = Array.isArray(fmpData) ? fmpData : fmpData?.historical ?? []
        if (rows.length > 0) {
          await this.storeHistory(companyId, ticker, rows.map((d: any) => ({
            date: d.date,
            open: d.open ?? d.close ?? 0,
            high: d.high ?? d.close ?? 0,
            low: d.low ?? d.close ?? 0,
            close: d.close ?? 0,
            volume: d.volume ?? 0,
            changeAmt: d.change ?? null,
            changePct: d.changePercent ?? null,
            source: 'fmp'
          })))
          return
        }
      } catch (fmpErr: any) {
        this.logger.warn(`FMP history failed for ${ticker}: ${fmpErr.message}, trying yfinance fallback`)
      }

      const nlpUrl = this.config.get('NLP_SERVICE_URL') || 'http://localhost:8000'
      const { data: yfData } = await axios.get(`${nlpUrl}/history/${ticker}`, {
        params:  { days: 400 },
        timeout: 30000,
      })

      const history: any[] = yfData?.history || []
      if (history.length > 0) {
        await this.storeHistory(companyId, ticker, history.map(d => ({ ...d, source: 'yfinance' })))
      }
    } catch (err: any) {
      this.logger.error(`Complete history failure for ${ticker}: ${err.message}`)
    }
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
    for (const day of candles) {
      await this.prisma.priceHistory.upsert({
        where: {
          ticker_date_interval: {
            ticker,
            date:     new Date(day.date),
            interval: '1d',
          },
        },
        create: {
          companyId, ticker,
          interval:  '1d',
          date:      new Date(day.date),
          open:      day.open,
          high:      day.high,
          low:       day.low,
          close:     day.close,
          volume:    day.volume,
          changeAmt: day.changeAmt,
          changePct: day.changePct,
          source:    day.source,
        },
        update: {
          open:      day.open,
          high:      day.high,
          low:       day.low,
          close:     day.close,
          volume:    day.volume,
          changeAmt: day.changeAmt,
          changePct: day.changePct,
          source:    day.source,
        },
      })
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
  async fetchMassiveHistory(ticker: string) {
    const massiveKey = this.config.get('MASSIVE_API_KEY')
    if (!massiveKey) {
      throw new Error('MASSIVE_API_KEY is not configured')
    }

    try {
      const end = new Date()
      const start = new Date()
      start.setFullYear(start.getFullYear() - 2)

      const startStr = start.toISOString().split('T')[0]
      const endStr = end.toISOString().split('T')[0]

      const url = `https://api.massive.com/v2/aggs/ticker/${ticker}/range/1/day/${startStr}/${endStr}?apiKey=${massiveKey}`
      this.logger.log(`Fetching 2-year history for ${ticker} from Massive: ${url}`)

      const { data } = await axios.get(url, { timeout: 15000 })

      if (data.results && data.results.length > 0) {
        const companyId = await this.getCompanyId(ticker)

        // Massive returns results in the 'results' array where:
        // c: close, h: high, l: low, o: open, v: volume, t: timestamp
        const candles = data.results.map((d: any) => ({
          date: new Date(d.t).toISOString(),
          open: d.o,
          high: d.h,
          low: d.l,
          close: d.c,
          volume: d.v,
          changeAmt: d.c - d.o,
          changePct: ((d.c - d.o) / d.o) * 100,
          source: 'massive'
        }))

        await this.storeHistory(companyId, ticker, candles)
        return candles
      }
      return []
    } catch (err: any) {
      this.logger.error(`Massive history failure for ${ticker}: ${err.message}`)
      throw err
    }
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
