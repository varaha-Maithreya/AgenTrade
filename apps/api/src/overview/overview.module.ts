import { Module } from '@nestjs/common'
import { OverviewService } from './overview.service'
import { OverviewController } from './overview.controller'
import { PrismaService } from '../prisma/prisma.service'
import { FmpModule } from '../fmp/fmp.module'

@Module({
  imports: [FmpModule],
  controllers: [OverviewController],
  providers: [OverviewService, PrismaService],
})
export class OverviewModule {}