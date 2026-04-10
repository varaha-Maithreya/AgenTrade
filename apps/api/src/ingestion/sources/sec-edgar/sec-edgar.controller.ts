import { Controller, Get, Post, Body, Logger, Query, Param } from '@nestjs/common'
import { SecEdgarService } from './sec-edgar.service'

@Controller('sec-edgar')
export class SecEdgarController {
  private readonly logger = new Logger(SecEdgarController.name)

  constructor(private readonly secEdgarService: SecEdgarService) {}

  @Post('fetch-insider')
  async fetchInsiderTransactions(@Body('tickers') tickers?: string[]) {
    this.logger.log('Manual trigger: fetching insider transactions')
    if (tickers && tickers.length > 0) {
      const result = await this.secEdgarService.fetchAndSaveInsiderTransactionsForTickers(tickers)
      return { message: `Fetched ${result.fetched} transactions, saved ${result.saved} new records`, ...result }
    }
    return { message: 'Provide tickers in request body: { "tickers": ["AAPL", "MSFT"] }' }
  }

  @Get('cik/:ticker')
  async getCikForTicker(@Param('ticker') ticker: string) {
    const cik = await this.secEdgarService.getCikForTicker(ticker)
    if (!cik) {
      return { ticker, cik: null, message: 'CIK not found for this ticker' }
    }
    return { ticker, cik }
  }

  @Get('filings/form4')
  async getRecentForm4Filings(
    @Query('days') days?: string,
    @Query('limit') limit?: string,
  ) {
    const daysBack = days ? parseInt(days, 10) : 7
    const limitNum = limit ? parseInt(limit, 10) : 500
    const filings = await this.secEdgarService.fetchRecentForm4Filings(daysBack, limitNum)
    return { count: filings.length, filings }
  }

  @Get('insider/:ticker')
  async getInsiderTransactionsForTicker(
    @Param('ticker') ticker: string,
    @Query('fetch') fetchNew?: string,
  ) {
    if (fetchNew === 'true') {
      const result = await this.secEdgarService.fetchAndSaveInsiderTransactionsForTickers([ticker])
      return { message: `Fetched ${result.fetched}, saved ${result.saved}`, ...result }
    }
    return { message: 'Add ?fetch=true to fetch new data from SEC' }
  }
}
