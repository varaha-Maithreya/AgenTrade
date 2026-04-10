import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { CryptoService } from './crypto.service'

@Injectable()
export class CryptoScheduler {
  private readonly logger = new Logger(CryptoScheduler.name)

  constructor(private cryptoService: CryptoService) {}

  @Cron('0 * * * *')
  async scheduledFetch() {
    this.logger.log('Scheduled crypto price fetch starting...')
    try {
      const result = await this.cryptoService.fetchAndSave(50)
      this.logger.log(`Crypto fetch complete — ${result.fetched} fetched, ${result.saved} saved`)
    } catch (err) {
      this.logger.error('Scheduled crypto fetch failed', err)
    }
  }
}
