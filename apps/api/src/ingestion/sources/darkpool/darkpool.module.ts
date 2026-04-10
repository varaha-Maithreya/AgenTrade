import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { DarkPoolService } from './darkpool.service'
import { DarkPoolController } from './darkpool.controller'
import { DarkPoolScheduler } from './darkpool.scheduler'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [DarkPoolController],
  providers: [DarkPoolService, DarkPoolScheduler, PrismaService],
  exports: [DarkPoolService],
})
export class DarkPoolModule {}
