import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ChatService } from './chat.service'
import { ChatController } from './chat.controller'
import { MemoryService } from './memory.service'
import { BenchmarkService } from './benchmark.service'
import { PrismaService } from '../prisma/prisma.service'
import { LlmModule } from '../llm/llm.module'
import { QuantModule } from '../quant/quant.module'

@Module({
  imports:     [ConfigModule, LlmModule, QuantModule],
  controllers: [ChatController],
  providers:   [ChatService, MemoryService, BenchmarkService, PrismaService],
  exports:     [ChatService, MemoryService, BenchmarkService],
})
export class ChatModule {}
