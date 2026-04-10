import { Module } from '@nestjs/common'
import { TechnicalService } from './technical.service'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  providers: [TechnicalService, PrismaService],
  exports:   [TechnicalService],
})
export class TechnicalModule {}