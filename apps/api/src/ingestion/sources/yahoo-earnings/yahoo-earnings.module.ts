import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { YahooEarningsService } from './yahoo-earnings.service'
import { YahooEarningsController } from './yahoo-earnings.controller'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [YahooEarningsController],
  providers: [YahooEarningsService, PrismaService],
  exports: [YahooEarningsService],
})
export class YahooEarningsModule {}
