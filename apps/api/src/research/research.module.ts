import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { PriceModule } from '../prices/price.module'
import { ResearchController } from './research.controller'
import { ResearchService } from './research.service'

@Module({
  imports: [ConfigModule, PriceModule],
  controllers: [ResearchController],
  providers: [ResearchService],
  exports: [ResearchService],
})
export class ResearchModule {}
