import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { IngestionService } from './ingestion.service'

@Injectable()
export class IngestionScheduler {
  private readonly logger = new Logger(IngestionScheduler.name)

  constructor(private ingestionService: IngestionService) {}

  // Run every 30 minutes automatically
  @Cron('*/30 * * * *')
  async scheduledIngestion() {
    this.logger.log('Scheduled ingestion starting...')
    try {
      await this.ingestionService.runIngestionCycle()
    } catch (err) {
      this.logger.error('Scheduled ingestion failed:', err instanceof Error ? err.message : String(err))
    }
  }
}