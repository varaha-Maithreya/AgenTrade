import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { DividendsService } from './dividends.service'

@Injectable()
export class DividendsScheduler {
  private readonly logger = new Logger(DividendsScheduler.name)

  constructor(private dividendsService: DividendsService) {}

  @Cron('0 6 * * *')
  async scheduledFetch() {
    this.logger.log('Scheduled dividend data fetch starting...')
    try {
      const tickers = await this.dividendsService.getPortfolioTickers()

      if (tickers.length === 0) {
        this.logger.log('No portfolio holdings found — skipping dividend fetch')
        return
      }

      const result = await this.dividendsService.fetchAndSaveForTickers(tickers, 365)
      this.logger.log(`Dividend fetch complete — ${result.fetched} fetched, ${result.saved} saved`)
    } catch (err) {
      this.logger.error('Scheduled dividend fetch failed', err)
    }
  }
}
