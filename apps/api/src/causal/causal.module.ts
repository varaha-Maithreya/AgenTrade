import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { BullModule } from '@nestjs/bullmq'
import { CausalService } from './causal.service'
import { CausalController } from './causal.controller'
import { CausalProcessor } from './causal.processor'
import { PrismaService } from '../prisma/prisma.service'
import { LlmModule } from '../llm/llm.module'
import { Neo4jService } from '../neo4j/neo4j.service'

@Module({
  imports: [
    ConfigModule, 
    LlmModule,
    BullModule.registerQueue({
      name: 'macro-analysis',
    }),
  ],
  controllers: [CausalController],
  providers:   [CausalService, PrismaService, CausalProcessor, Neo4jService],
  exports:     [CausalService],
})
export class CausalModule {}