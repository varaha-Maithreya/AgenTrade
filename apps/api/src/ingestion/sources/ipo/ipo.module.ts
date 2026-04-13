import { Module } from '@nestjs/common'
import { IPOService } from './ipo.service'
import { IPOScheduler } from './ipo.scheduler'

@Module({
  providers: [IPOService, IPOScheduler],
  exports: [IPOService],
})
export class IPOModule {}
