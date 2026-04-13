import { Module } from '@nestjs/common'
import { SummarizationService } from './summarization.service'
import { EntityLinkingService } from './entity-linking.service'
import { TopicClusteringService } from './topic-clustering.service'
import { NlpController } from './nlp.controller'
import { LlmModule } from '../llm/llm.module'

@Module({
  imports: [LlmModule],
  controllers: [NlpController],
  providers: [SummarizationService, EntityLinkingService, TopicClusteringService],
  exports:   [SummarizationService, EntityLinkingService, TopicClusteringService],
})
export class NlpModule {}
