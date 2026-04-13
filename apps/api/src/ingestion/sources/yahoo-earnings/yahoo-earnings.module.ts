import { Module } from '@nestjs/common'
import { YahooEarningsService } from './yahoo-earnings.service'

@Module({
  providers: [YahooEarningsService],
  exports:   [YahooEarningsService],
})
export class YahooEarningsModule {}
