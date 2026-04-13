import { Module } from '@nestjs/common'
import { DividendsService } from './dividends.service'
import { DividendsScheduler } from './dividends.scheduler'

@Module({
  providers: [DividendsService, DividendsScheduler],
  exports: [DividendsService],
})
export class DividendsModule {}
