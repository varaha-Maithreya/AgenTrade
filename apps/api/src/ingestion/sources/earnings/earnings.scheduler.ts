import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { EarningsService } from './earnings.service'

@Injectable()
export class EarningsScheduler {
  private readonly logger = new Logger(EarningsScheduler.name)

  constructor(private earningsService: EarningsService) {}

  @Cron(CronExpression.EVERY_DAY_AT_7AM)
  async scheduledFetch() {
    this.logger.log('Scheduled earnings calendar fetch starting...')
    try {
      const upcomingCount = await this.earningsService.fetchAndSaveUpcoming(30)
      this.logger.log(`Earnings fetch complete — ${upcomingCount} upcoming events saved`)

      const pastCount = await this.earningsService.fetchAndSavePast(7)
      this.logger.log(`Past earnings fetch complete — ${pastCount} past events saved`)
    } catch (err: any) {
      this.logger.error(`Scheduled earnings fetch failed: ${err.message}`)
    }
  }
}
