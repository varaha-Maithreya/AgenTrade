import { Controller, Post, Logger } from '@nestjs/common'
import { IngestionService } from './ingestion.service'

@Controller('api/ingestion')
export class IngestionController {
  private readonly logger = new Logger(IngestionController.name)

  constructor(private readonly ingestionService: IngestionService) {}

  @Post('trigger')
  async triggerNow() {
    this.logger.log('Manual ingestion trigger received')
    // Run in background — don't await so HTTP responds immediately
    void this.ingestionService.runIngestionCycle().catch(err =>
      this.logger.error('Manual ingestion failed:', err?.message)
    )
    return { queued: true, timestamp: new Date().toISOString() }
  }
}
