import { Module } from '@nestjs/common'
import { OverviewService } from './overview.service'
import { OverviewController } from './overview.controller'
import { PrismaService } from '../prisma/prisma.service'
import { SectorScraperService } from '../common/sector-scraper.service'

@Module({
  controllers: [OverviewController],
  providers: [OverviewService, PrismaService, SectorScraperService],
})
export class OverviewModule {}