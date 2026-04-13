import { Module } from '@nestjs/common'
import { KalmanService } from './kalman.service'
import { PriceModule } from '../prices/price.module'

@Module({
  imports: [PriceModule],
  providers: [KalmanService],
  exports: [KalmanService],
})
export class KalmanModule {}
