import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { FundamentalService } from './fundamental.service'
import { FundamentalController } from './fundamental.controller'

@Module({
  imports:   [ConfigModule],
  controllers: [FundamentalController],
  providers: [FundamentalService],
  exports:   [FundamentalService],
})
export class FundamentalModule {}
