import { Module } from '@nestjs/common'
import { OverviewService } from './overview.service'
import { OverviewController } from './overview.controller'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  controllers: [OverviewController],
  providers: [OverviewService, PrismaService],
})
export class OverviewModule {}