import { Module } from '@nestjs/common'
import { FmpModule } from '../fmp/fmp.module'
import { PrismaModule } from '../prisma/prisma.module'
import { SectorSyncService } from './sector-sync.service'
import { SectorSyncController } from './sector-sync.controller'

@Module({
  imports: [FmpModule, PrismaModule],
  providers: [SectorSyncService],
  controllers: [SectorSyncController],
  exports: [SectorSyncService],
})
export class SectorSyncModule {}
