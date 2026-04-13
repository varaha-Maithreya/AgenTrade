import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { EarningsService } from './earnings.service'
import { EarningsScheduler } from './earnings.scheduler'

@Module({
  imports:   [ConfigModule],
  providers: [EarningsService, EarningsScheduler],
  exports: [EarningsService],
})
export class EarningsModule {}
