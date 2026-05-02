import { FundamentalModule } from '../fundamentals/fundamental.module'
import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { ConfigModule } from '@nestjs/config'
import { ChatService } from './chat.service'
import { ChatController } from './chat.controller'
import { McpController } from './mcp.controller'
import { WhatsAppController } from './whatsapp.controller'
import { MemoryService } from './memory.service'
import { BenchmarkService } from './benchmark.service'
import { GroupSessionManager } from './group-session.manager'
import { CopilotCliSessionManager } from './copilot-cli-session.manager'
import { CopilotCliService } from './copilot-cli.service'
import { GroupCommandService } from './group-command.service'
import { GroupChatQueueService } from './group-chat.queue.service'
import { GroupChatProcessor } from './group-chat.processor'
import { WhatsAppService } from './whatsapp.service'
import { WhatsAppOutboundProcessor } from './whatsapp-outbound.processor'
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
import { OrchestratorModule } from '../orchestrator/orchestrator.module'

@Module({
  imports:     [
    ConfigModule,
    BullModule.registerQueue({
      name: 'group-chat',
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: true,
        removeOnFail: false,
      },
    }),
    BullModule.registerQueue({
      name: 'whatsapp-outbound',
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 3000,
        },
        removeOnComplete: true,
        removeOnFail: false,
      },
    }),
    LlmModule,
    FundamentalModule,
    QuantModule,
    RiskModule,
    InsiderModule,
    CausalModule,
    FredModule,
    SearchModule,
    WebullModule,
    DataSourceModule,
    KnowledgeModule,
    ScreenerModule,
    FmpModule,
    PriceModule,
    OrchestratorModule,
  ],
  controllers: [ChatController, McpController, WhatsAppController],
  providers:   [
    ChatService,
    MemoryService,
    BenchmarkService,
    PrismaService,
    GroupSessionManager,
    CopilotCliSessionManager,
    CopilotCliService,
    GroupCommandService,
    GroupChatQueueService,
    GroupChatProcessor,
    WhatsAppService,
    WhatsAppOutboundProcessor,
  ],
  exports:     [ChatService, MemoryService, BenchmarkService, GroupSessionManager, GroupChatQueueService],
})
export class ChatModule {}

