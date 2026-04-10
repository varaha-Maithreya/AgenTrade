import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron } from '@nestjs/schedule'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'

// New stable API base — all endpoints after Aug 31 2025
const FMP = 'https://financialmodelingprep.com/stable'

@Injectable()
export class PriceService {
  private readonly logger = new Logger(PriceService.name)
  private key: string

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    this.key = this.config.get('FMP_KEY') || ''
  }

  @Cron('*/15 9-16 * * 1-5')
async refreshLiveQuotes() {
  this.logger.log('Refreshing live quotes via FMP...')
  const companies = await this.prisma.company.findMany({
    where:  { isActive: true },
    select: { id: true, ticker: true },
  })

  let succeeded = 0

  for (const company of companies) {
    try {
      const { data } = await axios.get(`https://financialmodelingprep.com/stable/quote`, {
        params:  { symbol: company.ticker, apikey: this.key },
        timeout: 8000,
      })

      const quote = Array.isArray(data) ? data[0] : data
      if (!quote || !quote.price) continue

      await this.prisma.stockQuote.create({
        data: {
          companyId:    company.id,
          ticker:       company.ticker,
          price:        quote.price,
          open:         quote.open         || quote.price,
          high:         quote.dayHigh      || quote.price,
          low:          quote.dayLow       || quote.price,
          prevClose:    quote.previousClose || quote.price,
          change:       quote.change        || 0,
          changePct:    quote.changesPercentage || 0,
          volume:       quote.volume        || null,
          avgVolume:    quote.avgVolume      || null,
          marketCap:    quote.marketCap      || null,
          week52High:   quote.yearHigh       || null,
          week52Low:    quote.yearLow        || null,
          source:       'fmp',
          isMarketOpen: true,
        },
      })
      succeeded++

      // 300ms delay = ~200 req/min — well within Starter plan 300 req/min limit
      await new Promise(r => setTimeout(r, 300))

    } catch (err) {
      this.logger.warn(`Quote failed for ${company.ticker}: ${err.message}`)
    }
  }

  this.logger.log(`Quotes refreshed — ${succeeded}/${companies.length} companies`)
}

  @Cron('0 18 * * 1-5')
async refreshPriceHistory() {
  this.logger.log('Refreshing daily price history via FMP...')

  const companies = await this.prisma.company.findMany({
    where:  { isActive: true },
    select: { id: true, ticker: true },
  })

  // Sort: companies with NO history come first
  const withHistory = await this.prisma.priceHistory.groupBy({
    by:   ['ticker'],
    _max: { date: true },
  })
  const historyMap = new Map(withHistory.map(h => [h.ticker, h._max.date]))

  const sorted = [...companies].sort((a, b) => {
    const aDate = historyMap.get(a.ticker)
    const bDate = historyMap.get(b.ticker)
    if (!aDate && !bDate) return 0
    if (!aDate) return -1  // no history = top priority
    if (!bDate) return 1
    return aDate < bDate ? -1 : 1  // oldest history = next priority
  })

  const failed:   string[] = []
  let succeeded = 0

  for (const company of sorted) {
    try {
      await this.fetchDailyHistory(company.id, company.ticker)
      succeeded++
      this.logger.debug(`History fetched: ${company.ticker}`)
      await new Promise(r => setTimeout(r, 250))
    } catch (err: any) {
      this.logger.warn(`History failed for ${company.ticker}: ${err.message}`)
      failed.push(company.ticker)
    }
  }

  // Retry failed ones once
  if (failed.length > 0) {
    this.logger.log(`Retrying ${failed.length} failed tickers...`)
    await new Promise(r => setTimeout(r, 2000))

    for (const ticker of failed) {
      const company = companies.find(c => c.ticker === ticker)
      if (!company) continue
      try {
        await this.fetchDailyHistory(company.id, company.ticker)
        succeeded++
        await new Promise(r => setTimeout(r, 500))
      } catch (err: any) {
        this.logger.warn(`Retry failed for ${ticker}: ${err.message}`)
      }
    }
  }

  this.logger.log(`Price history complete — ${succeeded}/${companies.length} companies`)
}

async fetchDailyHistory(companyId: string, ticker: string) {
  try {
    // Use Python/yfinance for history — free, no limits, covers all tickers
    const nlpUrl = this.config.get('NLP_SERVICE_URL') || 'http://localhost:8000'
    const { data } = await axios.get(`${nlpUrl}/history/${ticker}`, {
      params:  { days: 400 },
      timeout: 30000, // yfinance can be slow first time
    })

    const history: any[] = data?.history || []

    if (history.length === 0) {
      this.logger.warn(`No history returned for ${ticker}`)
      return
    }

    this.logger.debug(`${ticker}: storing ${history.length} candles from yfinance`)

    for (const day of history) {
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
          source:    'yfinance',
        },
        update: {
          open:      day.open,
          high:      day.high,
          low:       day.low,
          close:     day.close,
          volume:    day.volume,
          changeAmt: day.changeAmt,
          changePct: day.changePct,
        },
      })
    }

    this.logger.log(`${ticker}: ${history.length} days stored`)

  } catch (err: any) {
    this.logger.warn(`History failed for ${ticker}: ${err.message}`)
  }
}
  async fetchIntraday(ticker: string) {
    const today = new Date().toISOString().split('T')[0]
    // New stable endpoint for intraday data
    const { data } = await axios.get(`${FMP}/historical-chart/15min`, {
      params: {
        symbol: ticker,
        from:   today,
        apikey: this.key,
      },
      timeout: 10000,
    })

    if (!data || data.length === 0) return
    const companyId = await this.getCompanyId(ticker)

    for (const candle of data.slice(0, 30)) {
      await this.prisma.priceHistory.upsert({
        where: {
          ticker_date_interval: {
            ticker,
            date:     new Date(candle.date),
            interval: '15min',
          },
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
          open: candle.open, high: candle.high,
          low:  candle.low,  close: candle.close,
          volume: candle.volume,
        },
      })
    }
  }

  private async getCompanyId(ticker: string): Promise<string> {
    const c = await this.prisma.company.findUnique({
      where:  { ticker },
      select: { id: true },
    })
    return c?.id || ''
  }

  private chunk<T>(arr: T[], size: number): T[][] {
    return Array.from({ length: Math.ceil(arr.length / size) },
      (_, i) => arr.slice(i * size, i * size + size))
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
}