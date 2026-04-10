import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { DarkPoolService } from './darkpool.service'

@Injectable()
export class DarkPoolScheduler {
  private readonly logger = new Logger(DarkPoolScheduler.name)

  constructor(private darkPoolService: DarkPoolService) {}

  @Cron('0 20 * * 5')
  async scheduledFetch() {
    this.logger.log('Scheduled dark pool data fetch starting...')
    try {
      const result = await this.darkPoolService.fetchAndSave()
      this.logger.log(`Dark pool fetch complete — ${result.fetched} fetched, ${result.saved} saved`)
    } catch (err) {
      this.logger.error('Scheduled dark pool fetch failed', err)
    }
  }
}
