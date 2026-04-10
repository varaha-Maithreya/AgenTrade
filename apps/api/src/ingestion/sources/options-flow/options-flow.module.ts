import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { OptionsFlowService } from './options-flow.service'
import { OptionsFlowController } from './options-flow.controller'
import { OptionsFlowScheduler } from './options-flow.scheduler'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [OptionsFlowController],
  providers: [OptionsFlowService, OptionsFlowScheduler, PrismaService],
  exports: [OptionsFlowService],
})
export class OptionsFlowModule {}
