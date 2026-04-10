import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { IngestionService } from './ingestion.service'

@Injectable()
export class IngestionScheduler {
  private readonly logger = new Logger(IngestionScheduler.name)

  constructor(private ingestionService: IngestionService) {}

  // Run every 15 minutes automatically
  @Cron('*/30 * * * *')
async scheduledIngestion() {
  this.logger.log('Scheduled ingestion starting...')
  await this.ingestionService.runIngestionCycle()
}
}