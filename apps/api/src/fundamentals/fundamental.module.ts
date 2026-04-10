import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { FundamentalService } from './fundamental.service'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  imports:   [ConfigModule],
  providers: [FundamentalService, PrismaService],
  exports:   [FundamentalService],
})
export class FundamentalModule {}