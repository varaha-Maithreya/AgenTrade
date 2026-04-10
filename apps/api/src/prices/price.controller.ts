import { Controller, Post, Body, Get, Query, Logger } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { PriceService } from './price.service'
import { PrismaService } from '../prisma/prisma.service'

@ApiTags('prices')
@Controller('api/prices')
export class PriceController {
  private readonly logger = new Logger(PriceController.name)

  constructor(
    private readonly priceService: PriceService,
    private readonly prisma: PrismaService,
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
}
