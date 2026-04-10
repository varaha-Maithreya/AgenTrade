import { Controller, Get, Post, Logger, Query } from '@nestjs/common'
import { YahooEarningsService } from './yahoo-earnings.service'

@Controller('yahoo-earnings')
export class YahooEarningsController {
  private readonly logger = new Logger(YahooEarningsController.name)

  constructor(private readonly yahooEarningsService: YahooEarningsService) {}

  @Post('fetch')
  async fetchEarnings(@Query('symbols') symbols?: string) {
    this.logger.log('Manual trigger: fetching Yahoo earnings')

    if (!symbols) {
      this.logger.log('No symbols provided, fetching portfolio earnings')
      const result = await this.yahooEarningsService.fetchAndSavePortfolioEarnings()
      return { message: `Fetched ${result.fetched} events, saved ${result.saved} records`, ...result }
    }

    const symbolList = symbols.split(',').map(s => s.trim().toUpperCase())
    const result = await this.yahooEarningsService.fetchAndSaveBySymbols(symbolList)
    return { message: `Fetched ${result.fetched} events, saved ${result.saved} records for ${symbolList.join(', ')}`, ...result }
  }
}
