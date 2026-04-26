import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { PriceService } from './price.service'
import { PriceController } from './price.controller'
import { PrismaService } from '../prisma/prisma.service'
import { YahooService } from '../yahoo/yahoo.service'

@Module({
  imports:     [ConfigModule],
  controllers: [PriceController],
  providers:   [PriceService, PrismaService, YahooService],
  exports:     [PriceService],
})
export class PriceModule {}