import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { ConfigModule } from '@nestjs/config'
import { IngestionService } from './ingestion.service'
import { IngestionScheduler } from './ingestion.scheduler'
import { IngestionProcessor } from './ingestion.processor'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  imports: [
    ConfigModule,
    BullModule.registerQueue({ name: 'analysis' }),
  ],
  providers: [
    PrismaService,
    IngestionService,
    IngestionScheduler,
    IngestionProcessor,
  ],
  exports: [IngestionService],
})
export class IngestionModule {}