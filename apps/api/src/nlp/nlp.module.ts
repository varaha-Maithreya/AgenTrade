import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { SummarizationService } from './summarization.service'
import { EntityLinkingService } from './entity-linking.service'
import { TopicClusteringService } from './topic-clustering.service'
import { NlpController } from './nlp.controller'
import { PrismaService } from '../prisma/prisma.service'
import { LlmModule } from '../llm/llm.module'

@Module({
  imports: [ConfigModule, LlmModule],
  controllers: [NlpController],
  providers: [SummarizationService, EntityLinkingService, TopicClusteringService, PrismaService],
  exports: [SummarizationService, EntityLinkingService, TopicClusteringService],
})
export class NlpModule {}
