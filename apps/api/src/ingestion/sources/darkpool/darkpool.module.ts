import { Module } from '@nestjs/common'
import { DarkPoolService } from './darkpool.service'
import { DarkPoolScheduler } from './darkpool.scheduler'

@Module({
  providers: [DarkPoolService, DarkPoolScheduler],
  exports: [DarkPoolService],
})
export class DarkPoolModule {}
