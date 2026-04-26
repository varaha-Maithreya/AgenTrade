import { Module } from '@nestjs/common'
import { ScreenerService } from './screener.service'
import { ScreenerController } from './screener.controller'
import { PrismaService } from '../prisma/prisma.service'
import { FmpModule } from '../fmp/fmp.module'
import { YahooService } from '../yahoo/yahoo.service'

@Module({
  imports:      [FmpModule],
  controllers:  [ScreenerController],
  providers:    [ScreenerService, PrismaService, YahooService],
  exports:      [ScreenerService],
})
export class ScreenerModule {}
