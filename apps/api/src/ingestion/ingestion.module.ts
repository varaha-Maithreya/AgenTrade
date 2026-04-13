import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { ConfigModule } from '@nestjs/config'
import { IngestionService } from './ingestion.service'
import { IngestionScheduler } from './ingestion.scheduler'
import { IngestionProcessor } from './ingestion.processor'
import { IngestionController } from './ingestion.controller'
import { PrismaService } from '../prisma/prisma.service'
import { SearchModule } from '../search/search.module'

@Module({
  imports: [
    ConfigModule,
    BullModule.registerQueue({ 
      name: 'analysis',
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: true,
        removeOnFail: false, // Keep in DB for manual inspection (dead-letter logic)
      }
    }),
    SearchModule,
  ],
  providers: [
    PrismaService,
    IngestionService,
    IngestionScheduler,
    IngestionProcessor,
  ],
  controllers: [IngestionController],
  exports: [IngestionService],
})
export class IngestionModule {}