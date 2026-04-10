import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { PriceService } from './price.service'
import { PriceController } from './price.controller'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  imports:     [ConfigModule],
  controllers: [PriceController],
  providers:   [PriceService, PrismaService],
  exports:     [PriceService],
})
export class PriceModule {}