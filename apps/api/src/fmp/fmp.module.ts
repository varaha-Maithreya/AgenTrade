import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { FmpController } from './fmp.controller'
import { FmpDataController } from './fmp-data.controller'
import { FmpService } from './fmp.service'

@Module({
  imports: [ConfigModule],
  controllers: [FmpController, FmpDataController],
  providers: [FmpService],
  exports: [FmpService],
})
export class FmpModule {}
