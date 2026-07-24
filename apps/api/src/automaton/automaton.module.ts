import { Module } from '@nestjs/common'
import { AutomatonEngine } from './engine.service'
import { AgentFactory } from './agent.factory'
import { KnowledgeBase } from './knowledge.service'
import { AutomatonLedger } from './ledger.service'
import { WebullModule } from '../webull/webull.module'
import { GeminiService } from '../llm/gemini.service'
import { AutomatonController } from './automaton.controller'

@Module({
  imports: [WebullModule],
  controllers: [AutomatonController],
  providers: [
    AutomatonEngine,
    AgentFactory,
    KnowledgeBase,
    AutomatonLedger,
    GeminiService
  ],
  exports: [AutomatonEngine]
})
export class AutomatonModule {}
