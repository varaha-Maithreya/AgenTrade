import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { PriceModule } from '../prices/price.module'
import { BucketsController } from './buckets.controller'
import { BucketsService } from './buckets.service'

@Module({
  imports: [AuthModule, PriceModule],
  controllers: [BucketsController],
  providers: [BucketsService],
})
export class BucketsModule {}
