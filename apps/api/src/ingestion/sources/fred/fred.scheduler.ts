import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { FredService } from './fred.service'

@Injectable()
export class FredScheduler {
  private readonly logger = new Logger(FredScheduler.name)

  constructor(private fredService: FredService) {}

  @Cron('0 8 * * *')
  async scheduledFetch() {
    this.logger.log('Scheduled FRED economic data fetch starting...')
    try {
      const result = await this.fredService.fetchAndSaveAll()
      this.logger.log(`FRED fetch complete — ${result.fetched} fetched, ${result.saved} saved`)
    } catch (err) {
      this.logger.error('Scheduled FRED fetch failed', err)
    }
  }
}
