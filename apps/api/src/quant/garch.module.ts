import { Module } from '@nestjs/common'
import { GarchService } from './garch.service'
import { PriceModule } from '../prices/price.module'

@Module({
  imports: [PriceModule],
  providers: [GarchService],
  exports: [GarchService],
})
export class GarchModule {}
