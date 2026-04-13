import { Module } from '@nestjs/common'
import { OptionsFlowService } from './options-flow.service'
import { OptionsFlowScheduler } from './options-flow.scheduler'

@Module({
  providers: [OptionsFlowService, OptionsFlowScheduler],
  exports: [OptionsFlowService],
})
export class OptionsFlowModule {}
