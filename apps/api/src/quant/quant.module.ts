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
import { QuantController } from './quant.controller'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  controllers: [QuantController],
  providers:   [QuantService, MonteCarloService, BacktestService, PortfolioOptimizerService, OptionsPricingService, FactorExposureService, RegimeSwitchingService, RegressionService, HMMService, PrismaService],
  exports:     [QuantService, MonteCarloService, BacktestService, PortfolioOptimizerService, OptionsPricingService, FactorExposureService, RegimeSwitchingService, RegressionService, HMMService],
})
export class QuantModule {}
