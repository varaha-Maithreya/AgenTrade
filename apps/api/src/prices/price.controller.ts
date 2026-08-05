import { Controller, Post, Body, Get, Query, Logger } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { PriceService } from './price.service'
import { PrismaService } from '../prisma/prisma.service'
import { YahooService } from '../yahoo/yahoo.service'

@ApiTags('prices')
@Controller('api/prices')
export class PriceController {
  private readonly logger = new Logger(PriceController.name)

  constructor(
    private readonly priceService: PriceService,
    private readonly prisma: PrismaService,
    private readonly yahooService: YahooService,
  ) {}

  @ApiOperation({ summary: 'Seed price history for a ticker from Yahoo Finance via the NLP service' })
  @Post('seed')
  async seedPriceHistory(@Body() body: { ticker: string }) {
    const ticker = (body.ticker || '').toUpperCase().trim()
    if (!ticker) return { error: 'ticker is required' }

    const company = await this.prisma.company.findFirst({ where: { ticker } })
    if (!company) return { error: `Company ${ticker} not found in database` }

    try {
      await this.priceService.fetchDailyHistory(company.id, ticker)
      const count = await this.prisma.priceHistory.count({ where: { ticker } })
      return { ticker, stored: count, status: 'ok' }
    } catch (err: any) {
      return { error: err.message }
    }
  }

  @ApiOperation({ summary: 'Get OHLC price history for chart rendering' })
  @Get('chart')
  async getPriceChart(
    @Query('ticker') ticker: string,
    @Query('days') days: string,
  ) {
    const t = (ticker || '').toUpperCase().trim()
    if (!t) return { error: 'ticker required' }
    const numDays = Math.min(parseInt(days || '30', 10) || 30, 365)
    const since = new Date(Date.now() - numDays * 24 * 60 * 60 * 1000)

    // Ensure ticker + price data exists
    await this.priceService.ensurePriceData(t).catch(() => null)

    const rows = await this.prisma.priceHistory.findMany({
      where: { ticker: t, interval: '1d', date: { gte: since } },
      orderBy: { date: 'asc' },
      select: { date: true, close: true, open: true, high: true, low: true, volume: true },
    })

    if (rows.length === 0) {
      // Try fetching from FMP directly
      const history = await this.priceService.fetchDailyHistory(
        await this.priceService.ensureTickerExists(t), t
      ).catch(() => null)
      if (!history) return { ticker: t, data: [] }

      const fresh = await this.prisma.priceHistory.findMany({
        where: { ticker: t, interval: '1d', date: { gte: since } },
        orderBy: { date: 'asc' },
        select: { date: true, close: true },
      })
      return {
        ticker: t,
        data: fresh.map(r => ({
          date: r.date.toISOString().split('T')[0],
          price: r.close,
        })),
      }
    }

    return {
      ticker: t,
      currentPrice: rows.at(-1)?.close ?? 0,
      previousClose: rows.at(-2)?.close ?? rows.at(-1)?.close ?? 0,
      data: rows.map(r => ({
        date: new Date(r.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        price: r.close,
      })),
    }
  }

  @ApiOperation({ summary: 'Get price history row count for a ticker' })
  @Get('count')
  async getPriceCount(@Query('ticker') ticker: string) {
    if (!ticker) return { error: 'ticker is required' }
    const count = await this.prisma.priceHistory.count({
      where: { ticker: ticker.toUpperCase() },
    })
    const latest = await this.prisma.priceHistory.findFirst({
      where: { ticker: ticker.toUpperCase() },
      orderBy: { date: 'desc' },
      select: { date: true },
    })
    return { ticker: ticker.toUpperCase(), count, latestDate: latest?.date ?? null }
  }

  @ApiOperation({ summary: 'Get pre-market and after-hours bars from Yahoo Finance' })
  @Get('extended-hours')
  async getExtendedHours(@Query('ticker') ticker: string) {
    const t = (ticker ?? '').toUpperCase().trim()
    if (!t) return { preMarket: [], postMarket: [], marketState: null }
    return this.yahooService.getIntradayBars(t)
  }

  @ApiOperation({ summary: 'Predict ML price direction' })
  @Post('ml-predict')
  async runMlPrediction(@Body() body: { data: any[] }) {
    if (!body.data || body.data.length === 0) return { error: 'data array is required' }
    try {
      const result = await this.priceService.runMlPrediction(body.data)
      return result
    } catch (err: any) {
      this.logger.error(`ML prediction controller failure: ${err.message}`)
      return { error: err.message }
    }
  }

  @ApiOperation({ summary: 'Get 2 years of daily historical price data for a ticker from Massive' })
  @Post('massive-history')
  async fetchMassiveHistory(@Body() body: { ticker: string }) {
    const ticker = (body.ticker || '').toUpperCase().trim()
    if (!ticker) return { error: 'ticker is required' }
    try {
      const history = await this.priceService.fetchMassiveHistory(ticker)
      return { ticker, history }
    } catch (err: any) {
      this.logger.error(`Massive history failure for ${ticker}: ${err.message}`)
      return { error: err.message }
    }
  }
}
