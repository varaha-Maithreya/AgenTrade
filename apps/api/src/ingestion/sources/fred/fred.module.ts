import { Module } from '@nestjs/common'
import { FredService } from './fred.service'
import { FredScheduler } from './fred.scheduler'

@Module({
  providers: [FredService, FredScheduler],
  exports: [FredService],
})
export class FredModule {}
