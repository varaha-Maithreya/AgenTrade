import { Controller, Get, Post, Logger, Query, Body } from '@nestjs/common'
import { DividendsService } from './dividends.service'

@Controller('dividends')
export class DividendsController {
  private readonly logger = new Logger(DividendsController.name)

  constructor(private readonly dividendsService: DividendsService) {}

  @Post('fetch')
  async fetchDividends(@Body('tickers') tickers?: string[], @Query('days') days?: string) {
    this.logger.log('Manual trigger: fetching dividends')

    let tickerList: string[]
    if (tickers && tickers.length > 0) {
      tickerList = tickers.map(t => t.trim().toUpperCase())
    } else {
      tickerList = await this.dividendsService.getPortfolioTickers()
    }

    const daysBack = days ? parseInt(days, 10) : 365
    const result = await this.dividendsService.fetchAndSaveForTickers(tickerList, daysBack)
    return { message: `Fetched ${result.fetched} events, saved ${result.saved} records`, ...result }
  }

  @Get('upcoming')
  async getUpcomingDividends() {
    const events = await this.dividendsService.getUpcomingDividendsForPortfolio()
    return { count: events.length, events }
  }

  @Get(':ticker')
  async getDividendHistory(@Query('ticker') tickerParam?: string) {
    const ticker = tickerParam || ''
    if (!ticker) {
      return { error: 'Ticker query parameter is required' }
    }
    const events = await this.dividendsService.getDividendHistoryForTicker(ticker.toUpperCase())
    return { ticker: ticker.toUpperCase(), count: events.length, events }
  }

  @Get('yield')
  async getDividendYields() {
    const yields = await this.dividendsService.getDividendYieldsForPortfolio()
    return { count: yields.length, yields }
  }
}
