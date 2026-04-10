import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { SearchService } from './search.service'
import { SearchController } from './search.controller'
import { EmbeddingService } from './embedding.service'
import { RagService } from './rag.service'
import { RagController } from './rag.controller'
import { PrismaService } from '../prisma/prisma.service'
import { LlmModule } from '../llm/llm.module'

@Module({
  imports: [ConfigModule, LlmModule],
  controllers: [SearchController, RagController],
  providers: [SearchService, EmbeddingService, RagService, PrismaService],
  exports: [SearchService, RagService, EmbeddingService],
})
export class SearchModule {}
