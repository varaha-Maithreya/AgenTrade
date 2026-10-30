import { Controller, Post, Body, Get, Query, Logger, Res, BadRequestException } from '@nestjs/common'
import type { Response } from 'express'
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

    const result = await this.priceService.fetchDailyHistory(company.id, ticker)
    if (result.stored === 0) return { error: `No history found for ${ticker}`, details: result.errors }
    const count = await this.prisma.priceHistory.count({ where: { ticker, interval: '1d' } })
    return { ticker, stored: count, status: 'ok' }
  }

  @ApiOperation({ summary: 'Download years of daily price history for a ticker and store it' })
  @Post('history/download')
  async downloadHistory(@Body() body: { ticker: string; years?: number }) {
    const ticker = (body.ticker || '').toUpperCase().trim()
    if (!ticker) throw new BadRequestException('ticker is required')
    const result = await this.priceService.downloadHistory(ticker, body.years ?? 10)
    if (result.stored === 0) {
      throw new BadRequestException(`No history found for ${ticker}. ${result.errors.join('; ')}`)
    }
    return result
  }

  @ApiOperation({ summary: 'Download years of daily price history for several tickers' })
  @Post('history/download-many')
  async downloadHistoryMany(@Body() body: { tickers: string[] | string; years?: number }) {
    const list = Array.isArray(body.tickers) ? body.tickers : String(body.tickers ?? '').split(/[\s,]+/)
    const tickers = [...new Set(list.map(t => String(t).toUpperCase().trim()).filter(t => /^[A-Z0-9.\-^=]{1,15}$/.test(t)))]
    if (!tickers.length) throw new BadRequestException('tickers is required')
    if (tickers.length > 50) throw new BadRequestException('At most 50 tickers per request')
    const results = await this.priceService.downloadHistoryMany(tickers, body.years ?? 10)
    return { results, ok: results.filter(r => r.stored > 0).length, failed: results.filter(r => r.stored === 0).map(r => r.ticker) }
  }

  @ApiOperation({ summary: 'Export stored daily price history as a CSV file' })
  @Get('history/export')
  async exportHistory(
    @Query('ticker') ticker: string,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Res() res: Response,
  ) {
    const t = (ticker || '').toUpperCase().trim()
    if (!t || !/^[A-Z0-9.\-^=]{1,15}$/.test(t)) throw new BadRequestException('valid ticker is required')
    const parse = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : undefined)
    const csv = await this.priceService.exportHistoryCsv(t, parse(from), parse(to))
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${t}-daily-history.csv"`)
    res.send(csv)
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
      // Nothing stored yet: download, then read again
      const download = await this.priceService.fetchDailyHistory(
        await this.priceService.ensureTickerExists(t), t
      ).catch(() => null)
      if (!download?.stored) return { ticker: t, data: [] }

      rows.push(...await this.prisma.priceHistory.findMany({
        where: { ticker: t, interval: '1d', date: { gte: since } },
        orderBy: { date: 'asc' },
        select: { date: true, close: true, open: true, high: true, low: true, volume: true },
      }))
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
  @ApiOperation({ summary: 'Deprecated: use POST /api/prices/history/download. Downloads 2 years of daily history.' })
  @Post('massive-history')
  async fetchMassiveHistory(@Body() body: { ticker: string }) {
    return this.downloadHistory({ ticker: body.ticker, years: 2 })
  }
}
