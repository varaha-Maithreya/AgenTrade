import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { DividendsService } from './dividends.service'
import { DividendsController } from './dividends.controller'
import { DividendsScheduler } from './dividends.scheduler'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [DividendsController],
  providers: [DividendsService, DividendsScheduler, PrismaService],
  exports: [DividendsService],
})
export class DividendsModule {}
