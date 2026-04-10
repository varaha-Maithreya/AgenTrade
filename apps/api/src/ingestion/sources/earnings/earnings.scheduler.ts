import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { EarningsService } from './earnings.service'

@Injectable()
export class EarningsScheduler {
  private readonly logger = new Logger(EarningsScheduler.name)

  constructor(private earningsService: EarningsService) {}

  @Cron('0 7 * * *')
  async scheduledFetch() {
    this.logger.log('Scheduled earnings calendar fetch starting...')
    try {
      const upcoming = await this.earningsService.fetchAndSaveUpcoming(30)
      this.logger.log(`Earnings fetch complete — ${upcoming.fetched} upcoming events saved`)

      const past = await this.earningsService.fetchAndSavePast(7)
      this.logger.log(`Past earnings fetch complete — ${past.fetched} past events saved`)
    } catch (err) {
      this.logger.error('Scheduled earnings fetch failed', err)
    }
  }
}
