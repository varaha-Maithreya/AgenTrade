import { Module } from '@nestjs/common'
import { QuantService } from './quant.service'
import { MonteCarloService } from './montecarlo.service'
import { BacktestService } from './backtest.service'
import { PortfolioOptimizerService } from './optimizer.service'
import { OptionsPricingService } from './options.service'
import { FactorExposureService } from './factor-exposure.service'
import { RegimeSwitchingService } from './regime-switching.service'
import { RegressionService } from './regression.service'
import { HMMService } from './hmm.service'
import { TimesFMService } from './timesfm.service'
import { GarchService } from './garch.service'
import { KalmanService } from './kalman.service'
import { QuantController } from './quant.controller'
import { PythonCoderController } from './python-coder.controller'
import { PrismaService } from '../prisma/prisma.service'
import { PriceService } from '../prices/price.service'
import { ConfigService } from '@nestjs/config'
import { FundamentalModule } from '../fundamentals/fundamental.module'
import { TechnicalModule } from '../technical/technical.module'
import { MultiFactorModule } from '../multifactor/multifactor.module'
import { RiskModule } from '../risk/risk.module'

@Module({
  imports: [
    FundamentalModule,
    TechnicalModule,
    MultiFactorModule,
    RiskModule,
  ],
  controllers: [QuantController, PythonCoderController],
  providers:   [QuantService, MonteCarloService, BacktestService, PortfolioOptimizerService, OptionsPricingService, FactorExposureService, RegimeSwitchingService, RegressionService, HMMService, TimesFMService, GarchService, KalmanService, PriceService, ConfigService],
  exports:     [QuantService, MonteCarloService, BacktestService, PortfolioOptimizerService, OptionsPricingService, FactorExposureService, RegimeSwitchingService, RegressionService, HMMService, TimesFMService, GarchService, KalmanService],
})
export class QuantModule {}
