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
import { QuantController } from './quant.controller'
import { PrismaService } from '../prisma/prisma.service'
import { PriceService } from '../prices/price.service'
import { ConfigService } from '@nestjs/config'

@Module({
  controllers: [QuantController],
  providers:   [QuantService, MonteCarloService, BacktestService, PortfolioOptimizerService, OptionsPricingService, FactorExposureService, RegimeSwitchingService, RegressionService, HMMService, TimesFMService, PrismaService, PriceService, ConfigService],
  exports:     [QuantService, MonteCarloService, BacktestService, PortfolioOptimizerService, OptionsPricingService, FactorExposureService, RegimeSwitchingService, RegressionService, HMMService, TimesFMService],
})
export class QuantModule {}
