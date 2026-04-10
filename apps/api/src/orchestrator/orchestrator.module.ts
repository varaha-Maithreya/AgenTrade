import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { OrchestratorService } from './orchestrator.service'
import { PlannerService } from './planner.service'
import { OrchestratorController } from './orchestrator.controller'
import { PrismaService } from '../prisma/prisma.service'
import { LlmModule } from '../llm/llm.module'
import { QuantModule } from '../quant/quant.module'

@Module({
  imports:     [ConfigModule, LlmModule, QuantModule],
  controllers: [OrchestratorController],
  providers:   [OrchestratorService, PlannerService, PrismaService],
  exports:     [OrchestratorService, PlannerService],
})
export class OrchestratorModule {}
