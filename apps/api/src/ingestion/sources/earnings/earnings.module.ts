import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { EarningsService } from './earnings.service'
import { EarningsController } from './earnings.controller'
import { EarningsScheduler } from './earnings.scheduler'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [EarningsController],
  providers: [EarningsService, EarningsScheduler, PrismaService],
  exports: [EarningsService],
})
export class EarningsModule {}
