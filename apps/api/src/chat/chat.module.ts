import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ChatService } from './chat.service'
import { ChatController } from './chat.controller'
import { McpController } from './mcp.controller'
import { MemoryService } from './memory.service'
import { BenchmarkService } from './benchmark.service'
import { PrismaService } from '../prisma/prisma.service'
import { LlmModule } from '../llm/llm.module'
import { QuantModule } from '../quant/quant.module'
import { RiskModule } from '../risk/risk.module'
import { InsiderModule } from '../insider/insider.module'
import { CausalModule } from '../causal/causal.module'
import { FredModule } from '../ingestion/sources/fred/fred.module'
import { SearchModule } from '../search/search.module'
import { WebullModule } from '../webull/webull.module'
import { DataSourceModule } from '../data-sources/data-source.module'
import { KnowledgeModule } from '../knowledge/knowledge.module'
import { ScreenerModule } from '../screener/screener.module'
import { FmpModule } from '../fmp/fmp.module'
import { PriceModule } from '../prices/price.module'

@Module({
  imports:     [ConfigModule, LlmModule, QuantModule, RiskModule, InsiderModule, CausalModule, FredModule, SearchModule, WebullModule, DataSourceModule, KnowledgeModule, ScreenerModule, FmpModule, PriceModule],
  controllers: [ChatController, McpController],
  providers:   [ChatService, MemoryService, BenchmarkService, PrismaService],
  exports:     [ChatService, MemoryService, BenchmarkService],
})
export class ChatModule {}
