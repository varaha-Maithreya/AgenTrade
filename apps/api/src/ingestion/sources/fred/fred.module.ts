import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { FredService } from './fred.service'
import { FredController } from './fred.controller'
import { FredScheduler } from './fred.scheduler'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [FredController],
  providers: [FredService, FredScheduler, PrismaService],
  exports: [FredService],
})
export class FredModule {}
