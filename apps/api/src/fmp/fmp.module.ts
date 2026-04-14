import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { FmpController } from './fmp.controller'
import { FmpService } from './fmp.service'

@Module({
  imports: [ConfigModule],
  controllers: [FmpController],
  providers: [FmpService],
  exports: [FmpService],
})
export class FmpModule {}
