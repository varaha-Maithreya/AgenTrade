import { Module } from '@nestjs/common'
import { ScreenerService } from './screener.service'
import { ScreenerController } from './screener.controller'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  controllers: [ScreenerController],
  providers:   [ScreenerService, PrismaService],
  exports:     [ScreenerService],
})
export class ScreenerModule {}
