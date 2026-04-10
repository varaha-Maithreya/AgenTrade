import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { YahooEarningsService } from './yahoo-earnings.service'

@Injectable()
export class YahooEarningsScheduler {
  private readonly logger = new Logger(YahooEarningsScheduler.name)

  constructor(private yahooEarningsService: YahooEarningsService) {}

  @Cron('0 6 * * *')
  async scheduledFetch() {
    this.logger.log('Scheduled Yahoo earnings fetch starting...')
    try {
      const result = await this.yahooEarningsService.fetchAndSavePortfolioEarnings()
      this.logger.log(`Yahoo earnings fetch complete — ${result.fetched} fetched, ${result.saved} saved`)
    } catch (err) {
      this.logger.error('Scheduled Yahoo earnings fetch failed', err)
    }
  }
}
