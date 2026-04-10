import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { ConfigModule } from '@nestjs/config'
import { AnalysisController } from './analysis.controller'
import { AnalysisTriggerController } from './analysis-trigger.controller'
import { PrismaService } from '../prisma/prisma.service'
import { PriceService } from '../prices/price.service'
import { TechnicalService } from '../technical/technical.service'
import { FundamentalService } from '../fundamentals/fundamental.service'
import { MultiFactorService } from '../multifactor/multifactor.service'
import { EntryExitModule } from '../entryexit/entryexit.module'
import { EntryExitService } from '../entryexit/entryexit.service'
import { InsiderService } from 'src/insider/insider.service'

@Module({
  imports: [ConfigModule, EntryExitModule, BullModule.registerQueue({ name: 'analysis' })],
  controllers: [AnalysisController, AnalysisTriggerController],
  providers: [
    PrismaService,
    PriceService,
    TechnicalService,
    FundamentalService,
    MultiFactorService,
    InsiderService,
    EntryExitService,
  ],
})
export class AnalysisModule {}