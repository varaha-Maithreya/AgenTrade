import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import { ApiTags, ApiOperation, ApiQuery, ApiBody } from '@nestjs/swagger'
import { QuantService } from './quant.service'
import { MonteCarloService } from './montecarlo.service'
import { BacktestService, STRATEGIES, type Strategy } from './backtest.service'
import { PortfolioOptimizerService } from './optimizer.service'
import { OptionsPricingService } from './options.service'
import { FactorExposureService } from './factor-exposure.service'
import { RegimeSwitchingService } from './regime-switching.service'
import { RegressionService } from './regression.service'
import { HMMService } from './hmm.service'
import { TimesFMService } from './timesfm.service'
import { GarchService } from './garch.service'
import { KalmanService } from './kalman.service'
import { PriceService } from '../prices/price.service'
import { FundamentalService } from '../fundamentals/fundamental.service'
import { TechnicalService } from '../technical/technical.service'
import { MultiFactorService } from '../multifactor/multifactor.service'
import { RiskService } from '../risk/risk.service'
import type {
  MVOParams,
  FrontierParams,
  RiskParityParams,
  KellyParams,
  RebalanceParams,
} from './optimizer.service'

@ApiTags('quant')
@Controller('api/quant')
export class QuantController {
  constructor(
    private quantService: QuantService,
    private monteCarloService: MonteCarloService,
    private backtestService: BacktestService,
    private optimizer: PortfolioOptimizerService,
    private optionsPricingService: OptionsPricingService,
    private factorExposureService: FactorExposureService,
    private regimeSwitchingService: RegimeSwitchingService,
    private regressionService: RegressionService,
    private hmmService: HMMService,
    private timesFMService: TimesFMService,
    private garchService: GarchService,
    private kalmanService: KalmanService,
    private priceService: PriceService,
    private fundamentalService: FundamentalService,
    private technicalService: TechnicalService,
    private multiFactorService: MultiFactorService,
    private riskService: RiskService,
  ) {}

  @ApiOperation({ summary: 'Get portfolio risk metrics' })
  @Get('risk')
  async getPortfolioRisk() {
    return this.riskService.getRiskDashboard()
  }

  @ApiOperation({ summary: 'Get correlation matrix for given tickers' })
  @ApiQuery({ name: 'tickers', description: 'Comma-separated list of tickers', example: 'AAPL,NVDA,MSFT' })
  @Get('correlation')
  async getCorrelation(@Query('tickers') tickersStr: string) {
    const tickers = (tickersStr || '').split(',').map(t => t.trim().toUpperCase()).filter(Boolean)
    if (tickers.length < 2) {
      return { error: 'Provide at least 2 tickers separated by commas' }
    }
    // JIT
    for (const t of tickers) await this.priceService.ensurePriceData(t)
    
    return this.quantService.getCorrelationMatrix(tickers)
  }

  @ApiOperation({ summary: 'Detect market regime for a ticker' })
  @ApiQuery({ name: 'ticker', description: 'Stock ticker symbol', example: 'NVDA' })
  @Get('regime')
  async getRegime(@Query('ticker') ticker: string) {
    if (!ticker) return { error: 'Provide a ticker' }
    // JIT
    await this.priceService.ensurePriceData(ticker.toUpperCase())
    return this.quantService.detectRegime(ticker.toUpperCase())
  }

  @ApiOperation({ summary: 'Compare relative value between two tickers' })
  @ApiQuery({ name: 't1', description: 'First ticker symbol', example: 'NVDA' })
  @ApiQuery({ name: 't2', description: 'Second ticker symbol', example: 'AMD' })
  @Get('compare')
  async compareRelativeValue(
    @Query('t1') t1: string,
    @Query('t2') t2: string,
  ) {
    if (!t1 || !t2) return { error: 'Provide t1 and t2' }
    // JIT
    await this.priceService.ensurePriceData(t1.toUpperCase())
    await this.priceService.ensurePriceData(t2.toUpperCase())
    await this.fundamentalService.ensureFundamentalsData(t1.toUpperCase())
    await this.fundamentalService.ensureFundamentalsData(t2.toUpperCase())
    await this.technicalService.ensureTechnicalAnalysis(t1.toUpperCase())
    await this.technicalService.ensureTechnicalAnalysis(t2.toUpperCase())
    await this.multiFactorService.ensureMultiFactorScore(t1.toUpperCase())
    await this.multiFactorService.ensureMultiFactorScore(t2.toUpperCase())

    return this.quantService.compareRelativeValue(t1.toUpperCase(), t2.toUpperCase())
  }

  @ApiOperation({ summary: 'Run Monte Carlo portfolio simulation' })
  @ApiBody({
    description: 'Portfolio simulation parameters',
    examples: {
      default: {
        summary: 'Portfolio simulation',
        value: { tickers: ['AAPL', 'NVDA'], days: 30, numSimulations: 10000, confidenceLevel: 0.95 },
      },
    },
  })
  @Post('montecarlo/portfolio')
  async runPortfolioSimulation(@Body() body: { tickers: string[]; days: number; numSimulations?: number; confidenceLevel?: number; weights?: Record<string, number> }) {
    if (!body.tickers || body.tickers.length === 0) {
      return { error: 'Provide at least one ticker' }
    }
    if (!body.days || body.days < 1) {
      return { error: 'Provide a valid number of days' }
    }
    return this.monteCarloService.runPortfolioSimulation({
      tickers: body.tickers,
      days: body.days,
      numSimulations: body.numSimulations,
      confidenceLevel: body.confidenceLevel,
      weights: body.weights,
    })
  }

  @ApiOperation({ summary: 'Run Monte Carlo single stock simulation' })
  @ApiBody({
    description: 'Single stock simulation parameters',
    examples: {
      default: {
        summary: 'Stock simulation',
        value: { ticker: 'NVDA', days: 30, numSimulations: 10000 },
      },
    },
  })
  @Post('montecarlo/stock')
  async runSingleStockSimulation(@Body() body: { ticker: string; days: number; numSimulations?: number; currentPrice?: number }) {
    if (!body.ticker) {
      return { error: 'Provide a ticker' }
    }
    // JIT
    await this.priceService.ensurePriceData(body.ticker.toUpperCase())

    if (!body.days || body.days < 1) {
      return { error: 'Provide a valid number of days' }
    }
    return this.monteCarloService.runSingleStockSimulation({
      ticker: body.ticker,
      days: body.days,
      numSimulations: body.numSimulations,
      currentPrice: body.currentPrice,
    })
  }

  @ApiOperation({ summary: 'Run scenario analysis' })
  @ApiBody({
    description: 'Scenario analysis parameters',
    examples: {
      default: {
        summary: 'Scenario analysis',
        value: {
          ticker: 'NVDA',
          days: 30,
          scenarios: [
            { name: 'Bull', driftAdjustment: 0.02, volAdjustment: 0.8 },
            { name: 'Base', driftAdjustment: 0, volAdjustment: 1 },
            { name: 'Bear', driftAdjustment: -0.02, volAdjustment: 1.5 },
          ],
        },
      },
    },
  })
  @Post('montecarlo/scenarios')
  async runScenarioAnalysis(@Body() body: { ticker: string; days: number; numSimulations?: number; scenarios: { name: string; driftAdjustment: number; volAdjustment: number }[] }) {
    if (!body.ticker) {
      return { error: 'Provide a ticker' }
    }
    if (!body.days || body.days < 1) {
      return { error: 'Provide a valid number of days' }
    }
    if (!body.scenarios || body.scenarios.length === 0) {
      return { error: 'Provide at least one scenario' }
    }
    return this.monteCarloService.runScenarioAnalysis({
      ticker: body.ticker,
      days: body.days,
      numSimulations: body.numSimulations,
      scenarios: body.scenarios,
    })
  }

  @ApiOperation({ summary: 'Mean-variance portfolio optimization' })
  @ApiBody({
    description: 'MVO parameters',
    examples: {
      default: {
        summary: 'Mean-variance optimization',
        value: { tickers: ['AAPL', 'NVDA', 'MSFT'], targetReturn: 0.15 },
      },
    },
  })
  @Post('optimize/mvo')
  async meanVarianceOptimize(@Body() params: MVOParams) {
    if (!params.tickers || params.tickers.length < 2) {
      return { error: 'Provide at least 2 tickers' }
    }
    params.tickers = params.tickers.map(t => t.toUpperCase())
    // JIT
    for (const t of params.tickers) await this.priceService.ensurePriceData(t)

    return this.optimizer.optimizeMeanVariance(params)
  }

  @ApiOperation({ summary: 'Generate efficient frontier points' })
  @ApiBody({
    description: 'Frontier parameters',
    examples: {
      default: {
        summary: 'Efficient frontier',
        value: { tickers: ['AAPL', 'NVDA', 'MSFT'], numPoints: 50 },
      },
    },
  })
  @Post('optimize/frontier')
  async efficientFrontier(@Body() params: FrontierParams) {
    if (!params.tickers || params.tickers.length < 2) {
      return { error: 'Provide at least 2 tickers' }
    }
    params.tickers = params.tickers.map(t => t.toUpperCase())
    // JIT
    for (const t of params.tickers) await this.priceService.ensurePriceData(t)

    return this.optimizer.generateEfficientFrontier(params)
  }

  @ApiOperation({ summary: 'Risk parity portfolio optimization' })
  @Post('optimize/risk-parity')
  async riskParity(@Body() params: RiskParityParams) {
    if (!params.tickers || params.tickers.length < 2) {
      return { error: 'Provide at least 2 tickers' }
    }
    params.tickers = params.tickers.map(t => t.toUpperCase())
    return this.optimizer.optimizeRiskParity(params)
  }

  @ApiOperation({ summary: 'Kelly criterion position sizing' })
  @Post('optimize/kelly')
  async kellySizing(@Body() params: KellyParams) {
    if (!params.ticker || params.winRate == null || params.avgWin == null || params.avgLoss == null) {
      return { error: 'Provide ticker, winRate, avgWin, and avgLoss' }
    }
    params.ticker = params.ticker.toUpperCase()
    return this.optimizer.kellyCriterion(params)
  }

  @ApiOperation({ summary: 'Suggest portfolio rebalancing trades' })
  @Post('optimize/rebalance')
  async rebalance(@Body() params: RebalanceParams) {
    if (!params.currentWeights || !params.targetWeights) {
      return { error: 'Provide currentWeights and targetWeights' }
    }
    return this.optimizer.suggestRebalance(params)
  }

  @ApiOperation({ summary: 'Run strategy backtest' })
  @ApiBody({
    description: 'Backtest parameters',
    examples: {
      default: {
        summary: 'Signal follow backtest',
        value: { ticker: 'NVDA', startDate: '2024-01-01', endDate: '2024-12-31', strategy: 'signal_follow', initialCapital: 100000 },
      },
    },
  })
  @Post('backtest')
  async runBacktest(@Body() body: {
    ticker: string
    startDate: string
    endDate: string
    strategy: Strategy
    initialCapital: number
    slippage?: number
    spread?: number
    commission?: number
    allocation?: number
    stopLossPct?: number
    holdoutFraction?: number
    benchmarkTicker?: string
  }) {
    const { ticker, startDate, endDate, strategy } = body

    if (!ticker || !startDate || !endDate || !strategy) {
      throw new BadRequestException('Provide ticker, startDate, endDate, and strategy')
    }
    if (!STRATEGIES.includes(strategy)) {
      throw new BadRequestException(`Strategy must be one of: ${STRATEGIES.join(', ')}`)
    }

    const parsedStartDate = new Date(startDate)
    const parsedEndDate = new Date(endDate)
    if (Number.isNaN(parsedStartDate.getTime()) || Number.isNaN(parsedEndDate.getTime()) || parsedStartDate >= parsedEndDate) {
      throw new BadRequestException('startDate must be a valid date before endDate')
    }

    const t = ticker.toUpperCase()
    const benchmarkTicker = (body.benchmarkTicker || 'SPY').toUpperCase()
    const coverage = { startDate: parsedStartDate, endDate: parsedEndDate, interval: '1d' as const }

    try {
      // Make sure the ticker and the benchmark both have history for the range
      await this.priceService.ensurePriceData(t, coverage)
      if (benchmarkTicker !== t) {
        await this.priceService.ensurePriceData(benchmarkTicker, coverage).catch(() => null)
      }

      return await this.backtestService.runBacktest({
        ticker: t,
        startDate: parsedStartDate,
        endDate: parsedEndDate,
        strategy,
        initialCapital: Number(body.initialCapital) || 100000,
        slippage: body.slippage,
        spread: body.spread,
        commission: body.commission,
        allocation: body.allocation,
        stopLossPct: body.stopLossPct,
        holdoutFraction: body.holdoutFraction,
        benchmarkTicker,
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      throw new BadRequestException(message)
    }
  }

  @ApiOperation({ summary: 'Get stored backtest results' })
  @ApiQuery({ name: 'ticker', required: false, description: 'Filter by ticker', example: 'NVDA' })
  @ApiQuery({ name: 'strategy', required: false, description: 'Filter by strategy', example: 'signal_follow' })
  @ApiQuery({ name: 'limit', required: false, description: 'Max results to return', example: '10' })
  @Get('backtest/results')
  async getBacktestResults(
    @Query('ticker') ticker?: string,
    @Query('strategy') strategy?: string,
    @Query('limit') limit?: string,
  ) {
    return this.backtestService.getBacktestResults({
      ticker: ticker?.toUpperCase(),
      strategy,
      limit: limit ? parseInt(limit, 10) : undefined,
    })
  }

  @ApiOperation({ summary: 'Evaluate signal accuracy' })
  @Post('signals/evaluate')
  async evaluateSignalAccuracy() {
    try {
      return await this.backtestService.evaluateSignalAccuracy()
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      return { error: message }
    }
  }

  @ApiOperation({ summary: 'Get signal accuracy summary' })
  @Get('signals/accuracy')
  async getSignalAccuracy() {
    try {
      return await this.backtestService.evaluateSignalAccuracy()
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      return { error: message }
    }
  }

  // ── Options Pricing endpoints ──

  /**
   * POST /api/quant/options/bs
   * Black-Scholes option pricing with Greeks.
   */
  @ApiOperation({ summary: 'Black-Scholes option pricing with Greeks' })
  @ApiBody({
    description: 'Option parameters',
    examples: {
      default: {
        summary: 'Call option pricing',
        value: { spot: 150, strike: 155, timeToExpiry: 0.25, riskFreeRate: 0.05, volatility: 0.3, optionType: 'call' },
      },
    },
  })
  @Post('options/bs')
  blackScholes(@Body() body: { spot: number; strike: number; timeToExpiry: number; riskFreeRate: number; volatility: number; optionType: 'call' | 'put' }) {
    const { spot, strike, timeToExpiry, riskFreeRate, volatility, optionType } = body
    if (!spot || !strike || !timeToExpiry || riskFreeRate === undefined || !volatility || !optionType) {
      return { error: 'Required: spot, strike, timeToExpiry, riskFreeRate, volatility, optionType' }
    }
    return this.optionsPricingService.blackScholes({ spot, strike, timeToExpiry, riskFreeRate, volatility, optionType })
  }

  /**
   * POST /api/quant/options/iv
   * Implied volatility from market price.
   */
  @ApiOperation({ summary: 'Calculate implied volatility from market price' })
  @ApiBody({
    description: 'Option parameters with market price',
    examples: {
      default: {
        summary: 'Implied volatility calculation',
        value: { spot: 150, strike: 155, timeToExpiry: 0.25, riskFreeRate: 0.05, marketPrice: 5.50, optionType: 'call' },
      },
    },
  })
  @Post('options/iv')
  impliedVolatility(@Body() body: { spot: number; strike: number; timeToExpiry: number; riskFreeRate: number; marketPrice: number; optionType: 'call' | 'put' }) {
    const { spot, strike, timeToExpiry, riskFreeRate, marketPrice, optionType } = body
    if (!spot || !strike || !timeToExpiry || riskFreeRate === undefined || !marketPrice || !optionType) {
      return { error: 'Required: spot, strike, timeToExpiry, riskFreeRate, marketPrice, optionType' }
    }
    return this.optionsPricingService.impliedVolatility({ spot, strike, timeToExpiry, riskFreeRate, marketPrice, optionType })
  }

  /**
   * POST /api/quant/options/chain
   * Build theoretical option chain.
   */
  @ApiOperation({ summary: 'Build theoretical option chain' })
  @ApiBody({
    description: 'Option chain parameters',
    examples: {
      default: {
        summary: 'Option chain',
        value: { spot: 150, volatility: 0.3, daysToExpiry: [30, 60, 90], strikes: [140, 145, 150, 155, 160] },
      },
    },
  })
  @Post('options/chain')
  buildOptionChain(@Body() body: { spot: number; volatility: number; daysToExpiry: number[]; strikes: number[]; riskFreeRate?: number }) {
    const { spot, volatility, daysToExpiry, strikes, riskFreeRate } = body
    if (!spot || !volatility || !daysToExpiry?.length || !strikes?.length) {
      return { error: 'Required: spot, volatility, daysToExpiry[], strikes[]' }
    }
    return this.optionsPricingService.buildOptionChain({ spot, volatility, daysToExpiry, strikes, riskFreeRate })
  }

  // ── Factor Exposure endpoints ──

  /**
   * POST /api/quant/factors/exposure
   * Multi-factor portfolio exposure analysis.
   */
  @ApiOperation({ summary: 'Multi-factor portfolio exposure analysis' })
  @Post('factors/exposure')
  async factorExposure(@Body() body: { tickers: string[]; weights?: Record<string, number> }) {
    const { tickers, weights } = body
    if (!tickers?.length) return { error: 'Required: tickers[]' }
    return this.factorExposureService.analyzeFactorExposure(tickers.map(t => t.toUpperCase()), weights)
  }

  /**
   * POST /api/quant/factors/attribution
   * Factor return attribution.
   */
  @ApiOperation({ summary: 'Factor return attribution analysis' })
  @Post('factors/attribution')
  async factorAttribution(@Body() body: { tickers: string[]; startDate: string; endDate: string }) {
    const { tickers, startDate, endDate } = body
    if (!tickers?.length || !startDate || !endDate) {
      return { error: 'Required: tickers[], startDate, endDate' }
    }
    return this.factorExposureService.factorAttribution({
      tickers: tickers.map(t => t.toUpperCase()),
      startDate: new Date(startDate),
      endDate: new Date(endDate),
    })
  }

  /**
   * GET /api/quant/factors/style
   * Style box analysis.
   */
  @ApiOperation({ summary: 'Style box analysis' })
  @ApiQuery({ name: 'tickers', description: 'Comma-separated list of tickers', example: 'AAPL,NVDA' })
  @Get('factors/style')
  async styleAnalysis(@Query('tickers') tickersStr: string) {
    const tickers = (tickersStr || '').split(',').map(t => t.trim().toUpperCase()).filter(Boolean)
    if (tickers.length < 1) {
      return { error: 'Provide at least 1 ticker' }
    }
    return this.factorExposureService.styleAnalysis({ tickers })
  }

  // ── Regime Switching endpoints ──

  /**
   * POST /api/quant/regime/switching
   * Regime-switching detection with k-means clustering.
   */
  @ApiOperation({ summary: 'Regime-switching detection with k-means clustering' })
  @Post('regime/switching')
  async detectRegimes(@Body() body: { ticker: string; lookbackDays?: number }) {
    const { ticker, lookbackDays } = body
    if (!ticker) return { error: 'Required: ticker' }
    return this.regimeSwitchingService.detectRegimes({ ticker: ticker.toUpperCase(), lookbackDays })
  }

  /**
   * POST /api/quant/regime/transition
   * Markov transition probability matrix.
   */
  @ApiOperation({ summary: 'Markov regime transition probability matrix' })
  @Post('regime/transition')
  async regimeTransitionMatrix(@Body() body: { ticker: string; lookbackDays?: number }) {
    const { ticker, lookbackDays } = body
    if (!ticker) return { error: 'Required: ticker' }
    return this.regimeSwitchingService.regimeTransitionMatrix({ ticker: ticker.toUpperCase(), lookbackDays })
  }

  /**
   * POST /api/quant/regime/forecast
   * Regime-adjusted return forecast.
   */
  @ApiOperation({ summary: 'Regime-adjusted return forecast' })
  @Post('regime/forecast')
  async regimeAdjustedForecast(@Body() body: { ticker: string; forecastDays: number }) {
    const { ticker, forecastDays } = body
    if (!ticker || !forecastDays) return { error: 'Required: ticker, forecastDays' }
    return this.regimeSwitchingService.regimeAdjustedForecast({ ticker: ticker.toUpperCase(), forecastDays })
  }

  /**
   * GET /api/quant/regime/multi-asset
   * Cross-asset regime analysis across portfolio holdings.
   */
  @ApiOperation({ summary: 'Cross-asset regime analysis across portfolio holdings' })
  @Get('regime/multi-asset')
  async multiAssetRegimeAnalysis() {
    return this.regimeSwitchingService.multiAssetRegimeAnalysis()
  }

  // ── Linear Regression Forecast ──

  @ApiOperation({ summary: 'OLS linear regression trend forecast with confidence intervals' })
  @Post('regression/forecast')
  async regressionForecast(@Body() body: { ticker: string; lookbackDays?: number; forecastDays?: number; confidenceLevel?: number }) {
    const { ticker, lookbackDays, forecastDays, confidenceLevel } = body
    if (!ticker) return { error: 'Required: ticker' }
    try {
      return await this.regressionService.forecast(
        ticker.toUpperCase(),
        lookbackDays ?? 90,
        forecastDays ?? 30,
        confidenceLevel ?? 95,
      )
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Unknown error' }
    }
  }

  // ── Hidden Markov Model ──

  @ApiOperation({ summary: 'Gaussian Hidden Markov Model with Baum-Welch training and Viterbi decoding' })
  @Post('hmm/analyze')
  async hmmAnalyze(@Body() body: { ticker: string; lookbackDays?: number; numStates?: number }) {
    const { ticker, lookbackDays, numStates } = body
    if (!ticker) return { error: 'Required: ticker' }
    try {
      return await this.hmmService.analyze(
        ticker.toUpperCase(),
        lookbackDays ?? 252,
        numStates ?? 2,
      )
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Unknown error' }
    }
  }

  @ApiOperation({ summary: 'TimesFM foundation model time-series forecast (Google Research)' })
  @ApiQuery({ name: 'ticker', description: 'Stock ticker symbol', example: 'NVDA' })
  @ApiQuery({ name: 'horizon', description: 'Forecast horizon in days', example: '32' })
  @Get('timesfm/forecast')
  async timesFMForecast(@Query('ticker') ticker: string, @Query('horizon') horizon?: string) {
    if (!ticker) return { error: 'Provide a ticker' }
    try {
      return await this.timesFMService.forecast(
        ticker.toUpperCase(),
        horizon ? parseInt(horizon, 10) : 32,
      )
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Unknown error' }
    }
  }

  @ApiOperation({ summary: 'GARCH(1,1) volatility model for time-varying volatility forecasting' })
  @ApiQuery({ name: 'ticker', description: 'Stock ticker symbol', example: 'NVDA' })
  @ApiQuery({ name: 'lookback', description: 'Number of days for analysis (default 252)', example: '252' })
  @Get('garch')
  async garchAnalyze(@Query('ticker') ticker: string, @Query('lookback') lookback?: string) {
    if (!ticker) return { error: 'Provide a ticker' }
    try {
      await this.priceService.ensurePriceData(ticker.toUpperCase())
      return await this.garchService.analyze(
        ticker.toUpperCase(),
        lookback ? parseInt(lookback, 10) : 252,
      )
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Unknown error' }
    }
  }

  @ApiOperation({ summary: 'GARCH volatility with configurable parameters and date range' })
  @ApiBody({
    description: 'GARCH computation parameters',
    schema: {
      type: 'object',
      properties: {
        ticker: { type: 'string', description: 'Stock ticker symbol', example: 'NVDA' },
        dateRange: {
          type: 'string',
          enum: ['1D', '5D', '1M', '3M', '6M', '1Y', 'ALL'],
          description: 'Preset date range or custom dates',
          example: '3M',
        },
        lookbackDays: { type: 'number', description: 'Optional explicit lookback bars for custom mode', example: 120 },
        omega: { type: 'number', description: 'GARCH omega parameter', example: 0.000002 },
        alpha: { type: 'number', description: 'GARCH alpha parameter', example: 0.1 },
        beta: { type: 'number', description: 'GARCH beta parameter', example: 0.85 },
      },
      required: ['ticker', 'dateRange'],
    },
  })
  @ApiQuery({ name: 'startDate', description: 'Custom start date (YYYY-MM-DD)', required: false })
  @ApiQuery({ name: 'endDate', description: 'Custom end date (YYYY-MM-DD)', required: false })
  @Post('garch/compute')
  async garchCompute(
    @Body() body: {
      ticker: string
      dateRange: '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'
      lookbackDays?: number
      omega?: number
      alpha?: number
      beta?: number
    },
    @Query('startDate') customStartDate?: string,
    @Query('endDate') customEndDate?: string,
  ) {
    const { ticker, dateRange, lookbackDays, omega, alpha, beta } = body

    if (!ticker || !dateRange) {
      return { error: 'Required: ticker, dateRange' }
    }

    try {
      const now = new Date()
      let resolvedLookbackDays = lookbackDays ?? 252
      let startDate = customStartDate ? new Date(customStartDate) : new Date(now)
      const endDate = customEndDate ? new Date(customEndDate) : new Date(now)

      if (!customStartDate && !customEndDate) {
        switch (dateRange) {
          case '1D':
            resolvedLookbackDays = Math.max(resolvedLookbackDays, 60)
            startDate = new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000)
            break
          case '5D':
            resolvedLookbackDays = Math.max(resolvedLookbackDays, 60)
            startDate = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000)
            break
          case '1M':
            resolvedLookbackDays = Math.max(resolvedLookbackDays, 60)
            startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
            break
          case '3M':
            resolvedLookbackDays = Math.max(resolvedLookbackDays, 90)
            startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
            break
          case '6M':
            resolvedLookbackDays = Math.max(resolvedLookbackDays, 180)
            startDate = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000)
            break
          case '1Y':
            resolvedLookbackDays = Math.max(resolvedLookbackDays, 365)
            startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000)
            break
          case 'ALL':
            resolvedLookbackDays = Math.max(resolvedLookbackDays, 730)
            startDate = new Date(now.getTime() - 730 * 24 * 60 * 60 * 1000)
            break
        }
      }

      await this.priceService.ensurePriceData(ticker.toUpperCase(), {
        startDate,
        endDate,
        interval: '1d',
      })

      return await this.garchService.analyze(ticker.toUpperCase(), {
        lookbackDays: resolvedLookbackDays,
        startDate: startDate.toISOString().split('T')[0],
        endDate: endDate.toISOString().split('T')[0],
        omega,
        alpha,
        beta,
      })
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Unknown error' }
    }
  }

  @ApiOperation({ summary: 'Kalman filter for adaptive trend estimation with uncertainty quantification' })
  @ApiQuery({ name: 'ticker', description: 'Stock ticker symbol', example: 'NVDA' })
  @ApiQuery({ name: 'lookback', description: 'Number of days for analysis (default 90)', example: '90' })
  @Get('kalman')
  async kalmanAnalyze(@Query('ticker') ticker: string, @Query('lookback') lookback?: string) {
    if (!ticker) return { error: 'Provide a ticker' }
    try {
      await this.priceService.ensurePriceData(ticker.toUpperCase())
      return await this.kalmanService.analyze(ticker.toUpperCase(), {
        lookbackDays: lookback ? parseInt(lookback, 10) : 90,
      })
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Unknown error' }
    }
  }

  @ApiOperation({ summary: 'Kalman filter with configurable parameters and date range' })
  @ApiBody({
    description: 'Kalman computation parameters',
    schema: {
      type: 'object',
      properties: {
        ticker: { type: 'string', description: 'Stock ticker symbol', example: 'NVDA' },
        dateRange: { 
          type: 'string', 
          enum: ['1D', '5D', '1M', '3M', '6M', '1Y', 'ALL'],
          description: 'Preset date range or custom dates',
          example: '3M'
        },
        processNoise: { type: 'number', description: 'Kalman process noise (q)', example: 0.05 },
        measurementNoise: { type: 'number', description: 'Kalman measurement noise (r)', example: 2.0 },
      },
      required: ['ticker', 'dateRange'],
    },
  })
  @ApiQuery({ name: 'startDate', description: 'Custom start date (YYYY-MM-DD)', required: false })
  @ApiQuery({ name: 'endDate', description: 'Custom end date (YYYY-MM-DD)', required: false })
  @Post('kalman/compute')
  async kalmanCompute(
    @Body() body: {
      ticker: string
      dateRange: '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'
      processNoise?: number
      measurementNoise?: number
    },
    @Query('startDate') customStartDate?: string,
    @Query('endDate') customEndDate?: string,
  ) {
    const { ticker, dateRange, processNoise, measurementNoise } = body

    if (!ticker || !dateRange) {
      return { error: 'Required: ticker, dateRange' }
    }

    try {
      await this.priceService.ensurePriceData(ticker.toUpperCase())

      // Resolve date range to actual dates
      const now = new Date()
      let startDate: Date
      let endDate: Date = new Date()
      let lookbackDays = 90

      if (customStartDate || customEndDate) {
        // Use custom date range if provided
        if (customStartDate) startDate = new Date(customStartDate)
        if (customEndDate) endDate = new Date(customEndDate)
      } else {
        // Use preset date range
        switch (dateRange) {
          case '1D':
            lookbackDays = 1
            startDate = new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000)
            break
          case '5D':
            lookbackDays = 5
            startDate = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000)
            break
          case '1M':
            lookbackDays = 30
            startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
            break
          case '3M':
            lookbackDays = 90
            startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
            break
          case '6M':
            lookbackDays = 180
            startDate = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000)
            break
          case '1Y':
            lookbackDays = 365
            startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000)
            break
          case 'ALL':
            lookbackDays = 730
            startDate = new Date(now.getTime() - 730 * 24 * 60 * 60 * 1000)
            break
          default:
            lookbackDays = 90
            startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
        }
      }

      const startDateStr = startDate.toISOString().split('T')[0]
      const endDateStr = endDate.toISOString().split('T')[0]

      return await this.kalmanService.analyze(ticker.toUpperCase(), {
        lookbackDays,
        processNoise: processNoise ?? 0.05,
        measurementNoise: measurementNoise ?? 2.0,
        startDate: startDateStr,
        endDate: endDateStr,
      })
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Unknown error' }
    }
  }
}
