import { Controller, Get, Post, Logger, Query, Param } from '@nestjs/common'
import { EarningsService } from './earnings.service'

@Controller('earnings')
export class EarningsController {
  private readonly logger = new Logger(EarningsController.name)

  constructor(private readonly earningsService: EarningsService) {}

  @Post('fetch/upcoming')
  async fetchUpcoming(@Query('days') days?: string) {
    this.logger.log('Manual trigger: fetching upcoming earnings')
    const daysAhead = days ? parseInt(days, 10) : 30
    const result = await this.earningsService.fetchAndSaveUpcoming(daysAhead)
    return { message: `Fetched ${result.fetched} events, saved ${result.saved} records`, ...result }
  }

  @Post('fetch/past')
  async fetchPast(@Query('days') days?: string) {
    this.logger.log('Manual trigger: fetching past earnings')
    const daysBack = days ? parseInt(days, 10) : 30
    const result = await this.earningsService.fetchAndSavePast(daysBack)
    return { message: `Fetched ${result.fetched} events, saved ${result.saved} records`, ...result }
  }

  @Get('upcoming')
  async getUpcomingEarnings(@Query('tickers') tickers?: string) {
    if (tickers) {
      const tickerList = tickers.split(',').map(t => t.trim().toUpperCase())
      const events = await this.earningsService.getUpcomingEarningsForTickers(tickerList)
      return { count: events.length, events }
    }
    const events = await this.earningsService.getUpcomingEarningsForPortfolio()
    return { count: events.length, events }
  }

  @Get('surprises')
  async getEarningsSurprises(
    @Query('ticker') ticker?: string,
    @Query('limit') limit?: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 50
    const surprises = await this.earningsService.getEarningsSurprises(ticker, limitNum)
    return { count: surprises.length, surprises }
  }

  @Get(':ticker')
  async getEarningsForTicker(@Param('ticker') ticker: string) {
    const events = await this.earningsService.getEarningsForTicker(ticker.toUpperCase())
    return { ticker, count: events.length, events }
  }
}
