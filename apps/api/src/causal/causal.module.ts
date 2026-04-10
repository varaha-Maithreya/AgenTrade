import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { CausalService } from './causal.service'
import { CausalController } from './causal.controller'
import { PrismaService } from '../prisma/prisma.service'
import { LlmModule } from '../llm/llm.module'

@Module({
  imports:     [ConfigModule, LlmModule],
  controllers: [CausalController],
  providers:   [CausalService, PrismaService],
  exports:     [CausalService],
})
export class CausalModule {}