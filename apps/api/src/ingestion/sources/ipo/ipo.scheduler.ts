import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { IPOService } from './ipo.service'

@Injectable()
export class IPOScheduler {
  private readonly logger = new Logger(IPOScheduler.name)

  constructor(private ipoService: IPOService) {}

  @Cron('0 7 * * 1')
  async scheduledFetch() {
    this.logger.log('Scheduled IPO calendar fetch starting...')
    try {
      const upcoming = await this.ipoService.fetchAndSaveUpcoming(90)
      this.logger.log(`IPO upcoming fetch complete — ${upcoming.fetched} fetched, ${upcoming.saved} saved`)

      const recent = await this.ipoService.fetchAndSaveRecent(30)
      this.logger.log(`IPO recent fetch complete — ${recent.fetched} fetched, ${recent.saved} saved`)
    } catch (err) {
      this.logger.error('Scheduled IPO fetch failed', err)
    }
  }
}
