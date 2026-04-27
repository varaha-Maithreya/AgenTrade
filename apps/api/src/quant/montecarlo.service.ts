import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

// ── Box-Muller transform for normal random number generation ──
function boxMuller(): number {
  const u1 = Math.random()
  const u2 = Math.random()
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
}

// ── Percentile helper ──
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const idx = (p / 100) * (sorted.length - 1)
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return sorted[lo]
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
}

// ── Clamp simulation count ──
function clampSimulations(n: number | undefined): number {
  if (n == null || n < 100) return 10000
  if (n > 50000) return 50000
  return Math.round(n)
}

// ── Fetch price history and compute mu/sigma for a ticker ──
async function fetchMuSigma(prisma: PrismaService, ticker: string): Promise<{ mu: number; sigma: number; currentPrice: number; daysOfData: number } | null> {
  const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
  const history = await prisma.priceHistory.findMany({
    where: { ticker, date: { gte: since } },
    orderBy: { date: 'asc' },
  })

  if (history.length < 5) return null

  const closes = history.map(h => Number(h.close))
  const currentPrice = closes[closes.length - 1]

  const returns: number[] = []
  for (let i = 1; i < closes.length; i++) {
    returns.push((closes[i] - closes[i - 1]) / closes[i - 1])
  }

  const mu = returns.reduce((a, b) => a + b, 0) / returns.length
  const variance = returns.reduce((a, b) => a + (b - mu) ** 2, 0) / returns.length
  const sigma = Math.sqrt(variance)

  return { mu, sigma: sigma || 0.0001, currentPrice, daysOfData: returns.length }
}

// ── GBM simulation for a single path ──
function simulateGbmPath(mu: number, sigma: number, days: number): number {
  const dt = 1 / 252
  let cumulativeReturn = 0
  for (let d = 0; d < days; d++) {
    const dW = boxMuller() * Math.sqrt(dt)
    const dailyReturn = mu * dt + sigma * dW
    cumulativeReturn += dailyReturn
  }
  return Math.exp(cumulativeReturn) - 1
}

// ── GBM simulation returning daily path ──
function simulateGbmPathDaily(mu: number, sigma: number, days: number): number[] {
  const dt = 1 / 252
  const path: number[] = [0]
  let cumulativeReturn = 0
  for (let d = 0; d < days; d++) {
    const dW = boxMuller() * Math.sqrt(dt)
    const dailyReturn = mu * dt + sigma * dW
    cumulativeReturn += dailyReturn
    path.push(Math.exp(cumulativeReturn) - 1)
  }
  return path
}

// ── Interfaces ──
interface PortfolioSimulationParams {
  tickers: string[]
  days: number
  numSimulations?: number
  confidenceLevel?: number
  weights?: Record<string, number>
}

interface SingleStockSimulationParams {
  ticker: string
  days: number
  numSimulations?: number
  currentPrice?: number
  /** Daily drift adjustment from news sentiment. Range -0.05 to +0.05. Positive = bullish bias. */
  sentimentBias?: number
  /** Volatility multiplier for event risk (earnings, macro). 1.0 = no change, 1.5 = 50% higher vol. */
  eventVolMultiplier?: number
}

export interface Scenario {
  name: string
  driftAdjustment: number
  volAdjustment: number
}

interface ScenarioAnalysisParams {
  ticker: string
  days: number
  numSimulations?: number
  scenarios: Scenario[]
}

export interface SimulationOutcome {
  percentiles: {
    p5: number
    p10: number
    p25: number
    p50: number
    p75: number
    p90: number
    p95: number
  }
  probabilityPositiveReturn: number
  probabilityLossGt10: number
  probabilityLossGt20: number
  probabilityLossGt30: number
  expectedValue: number
  standardDeviation: number
  worstCase: number
  bestCase: number
  numSimulations: number
}

interface DailyConfidenceBand {
  day: number
  p5: number
  p10: number
  p25: number
  p50: number
  p75: number
  p90: number
  p95: number
}

export interface SingleStockOutcome {
  ticker: string
  currentPrice: number
  mu: number
  sigma: number
  adjustedMu?: number
  adjustedSigma?: number
  sentimentBias?: number
  eventVolMultiplier?: number
  days: number
  numSimulations: number
  endPricePercentiles: {
    p5: number
    p10: number
    p25: number
    p50: number
    p75: number
    p90: number
    p95: number
  }
  expectedEndPrice: number
  confidenceBands: DailyConfidenceBand[]
  paths?: number[][] // Sample of simulated return paths
}

interface ScenarioResult {
  scenarioName: string
  driftAdjustment: number
  volAdjustment: number
  outcome: SimulationOutcome
}

export interface ScenarioAnalysisOutcome {
  ticker: string
  days: number
  numSimulations: number
  scenarios: ScenarioResult[]
}

@Injectable()
export class MonteCarloService {
  private readonly logger = new Logger(MonteCarloService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * Portfolio Monte Carlo simulation using GBM.
   */
  async runPortfolioSimulation(params: PortfolioSimulationParams): Promise<SimulationOutcome> {
    const { tickers, days, confidenceLevel = 95 } = params
    const numSimulations = clampSimulations(params.numSimulations)

    this.logger.log(`Running portfolio Monte Carlo: tickers=${tickers.join(',')}, days=${days}, sims=${numSimulations}`)

    if (tickers.length === 0) {
      return this._emptyOutcome(numSimulations)
    }

    // Fetch mu/sigma for each ticker
    const tickerParams = await Promise.all(
      tickers.map(t => fetchMuSigma(this.prisma, t.toUpperCase())),
    )

    const validTickers: { ticker: string; mu: number; sigma: number }[] = []
    for (let i = 0; i < tickers.length; i++) {
      const p = tickerParams[i]
      if (p) {
        validTickers.push({ ticker: tickers[i].toUpperCase(), mu: p.mu, sigma: p.sigma })
      }
    }

    if (validTickers.length === 0) {
      this.logger.warn('No valid price data for portfolio simulation')
      return this._emptyOutcome(numSimulations)
    }

    // Equal weights if not specified
    const weights = params.weights || {}
    const hasCustomWeights = Object.keys(weights).length > 0
    const n = validTickers.length
    const equalWeight = 1 / n

    // Run simulations
    const outcomes: number[] = []
    for (let s = 0; s < numSimulations; s++) {
      let portfolioReturn = 0
      for (const tp of validTickers) {
        const w = hasCustomWeights ? (weights[tp.ticker] || equalWeight) : equalWeight
        const singleReturn = simulateGbmPath(tp.mu, tp.sigma, days)
        portfolioReturn += w * singleReturn
      }
      outcomes.push(portfolioReturn)
    }

    return this._computeOutcome(outcomes, numSimulations)
  }

  /**
   * Single stock Monte Carlo simulation with daily confidence bands.
   */
  async runSingleStockSimulation(params: SingleStockSimulationParams): Promise<SingleStockOutcome> {
    const { ticker, days } = params
    const numSimulations = clampSimulations(params.numSimulations)

    this.logger.log(`Running single stock Monte Carlo: ticker=${ticker}, days=${days}, sims=${numSimulations}`)

    const p = await fetchMuSigma(this.prisma, ticker.toUpperCase())
    if (!p) {
      this.logger.warn(`No price data for ${ticker}`)
      return {
        ticker: ticker.toUpperCase(),
        currentPrice: params.currentPrice || 0,
        mu: 0,
        sigma: 0,
        days,
        numSimulations,
        endPricePercentiles: { p5: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, p95: 0 },
        expectedEndPrice: 0,
        confidenceBands: [],
      }
    }

    const { mu, sigma, currentPrice } = p
    const finalPrice = params.currentPrice || currentPrice

    // Apply event/sentiment adjustments to GBM parameters
    const sentimentBias = Math.max(-0.05, Math.min(0.05, params.sentimentBias ?? 0))
    const eventVolMultiplier = Math.max(0.5, Math.min(5.0, params.eventVolMultiplier ?? 1.0))
    const adjustedMu = mu + sentimentBias / 252  // Convert annual bias to daily
    const adjustedSigma = sigma * eventVolMultiplier

    // Run simulations — store full daily paths for confidence bands
    const dailyPaths: number[][] = []
    for (let s = 0; s < numSimulations; s++) {
      dailyPaths.push(simulateGbmPathDaily(adjustedMu, adjustedSigma, days))
    }

    // Compute confidence bands for each day
    const confidenceBands: DailyConfidenceBand[] = []
    for (let d = 0; d <= days; d++) {
      const dayReturns = dailyPaths.map(path => path[d])
      dayReturns.sort((a, b) => a - b)

      confidenceBands.push({
        day: d,
        p5: Number(percentile(dayReturns, 5).toFixed(6)),
        p10: Number(percentile(dayReturns, 10).toFixed(6)),
        p25: Number(percentile(dayReturns, 25).toFixed(6)),
        p50: Number(percentile(dayReturns, 50).toFixed(6)),
        p75: Number(percentile(dayReturns, 75).toFixed(6)),
        p90: Number(percentile(dayReturns, 90).toFixed(6)),
        p95: Number(percentile(dayReturns, 95).toFixed(6)),
      })
    }

    // End-of-period price distribution
    const endReturns = dailyPaths.map(path => path[path.length - 1])
    endReturns.sort((a, b) => a - b)

    const endPrices = endReturns.map(r => finalPrice * (1 + r))
    endPrices.sort((a, b) => a - b)

    const expectedEndPrice = endPrices.reduce((a, b) => a + b, 0) / endPrices.length

    return {
      ticker: ticker.toUpperCase(),
      currentPrice: finalPrice,
      mu: Number(mu.toFixed(6)),
      sigma: Number(sigma.toFixed(6)),
      adjustedMu: Number(adjustedMu.toFixed(6)),
      adjustedSigma: Number(adjustedSigma.toFixed(6)),
      sentimentBias,
      eventVolMultiplier,
      days,
      numSimulations,
      endPricePercentiles: {
        p5: Number(percentile(endPrices, 5).toFixed(2)),
        p10: Number(percentile(endPrices, 10).toFixed(2)),
        p25: Number(percentile(endPrices, 25).toFixed(2)),
        p50: Number(percentile(endPrices, 50).toFixed(2)),
        p75: Number(percentile(endPrices, 75).toFixed(2)),
        p90: Number(percentile(endPrices, 90).toFixed(2)),
        p95: Number(percentile(endPrices, 95).toFixed(2)),
      },
      expectedEndPrice: Number(expectedEndPrice.toFixed(2)),
      confidenceBands,
      paths: dailyPaths.slice(0, 20).map(path => path.map(v => Number(v.toFixed(6)))),
    }
  }

  /**
   * Scenario-based Monte Carlo analysis.
   */
  async runScenarioAnalysis(params: ScenarioAnalysisParams): Promise<ScenarioAnalysisOutcome> {
    const { ticker, days, scenarios } = params
    const numSimulations = clampSimulations(params.numSimulations)

    this.logger.log(`Running scenario analysis: ticker=${ticker}, scenarios=${scenarios.map(s => s.name).join(',')}, sims=${numSimulations}`)

    const p = await fetchMuSigma(this.prisma, ticker.toUpperCase())
    if (!p) {
      this.logger.warn(`No price data for ${ticker}`)
      return {
        ticker: ticker.toUpperCase(),
        days,
        numSimulations,
        scenarios: scenarios.map(sc => ({
          scenarioName: sc.name,
          driftAdjustment: sc.driftAdjustment,
          volAdjustment: sc.volAdjustment,
          outcome: this._emptyOutcome(numSimulations),
        })),
      }
    }

    const { mu, sigma } = p

    const results: ScenarioResult[] = []
    for (const scenario of scenarios) {
      const adjustedMu = mu * (1 + scenario.driftAdjustment)
      const adjustedSigma = sigma * (1 + scenario.volAdjustment)

      const outcomes: number[] = []
      for (let s = 0; s < numSimulations; s++) {
        outcomes.push(simulateGbmPath(adjustedMu, adjustedSigma, days))
      }

      results.push({
        scenarioName: scenario.name,
        driftAdjustment: scenario.driftAdjustment,
        volAdjustment: scenario.volAdjustment,
        outcome: this._computeOutcome(outcomes, numSimulations),
      })
    }

    return {
      ticker: ticker.toUpperCase(),
      days,
      numSimulations,
      scenarios: results,
    }
  }

  // ── Private helpers ──

  private _computeOutcome(outcomes: number[], numSimulations: number): SimulationOutcome {
    outcomes.sort((a, b) => a - b)

    const mean = outcomes.reduce((a, b) => a + b, 0) / outcomes.length
    const variance = outcomes.reduce((a, b) => a + (b - mean) ** 2, 0) / outcomes.length
    const stdDev = Math.sqrt(variance)

    const positiveCount = outcomes.filter(r => r > 0).length
    const lossGt10 = outcomes.filter(r => r < -0.10).length
    const lossGt20 = outcomes.filter(r => r < -0.20).length
    const lossGt30 = outcomes.filter(r => r < -0.30).length

    return {
      percentiles: {
        p5: Number(percentile(outcomes, 5).toFixed(6)),
        p10: Number(percentile(outcomes, 10).toFixed(6)),
        p25: Number(percentile(outcomes, 25).toFixed(6)),
        p50: Number(percentile(outcomes, 50).toFixed(6)),
        p75: Number(percentile(outcomes, 75).toFixed(6)),
        p90: Number(percentile(outcomes, 90).toFixed(6)),
        p95: Number(percentile(outcomes, 95).toFixed(6)),
      },
      probabilityPositiveReturn: Number(((positiveCount / numSimulations) * 100).toFixed(2)),
      probabilityLossGt10: Number(((lossGt10 / numSimulations) * 100).toFixed(2)),
      probabilityLossGt20: Number(((lossGt20 / numSimulations) * 100).toFixed(2)),
      probabilityLossGt30: Number(((lossGt30 / numSimulations) * 100).toFixed(2)),
      expectedValue: Number(mean.toFixed(6)),
      standardDeviation: Number(stdDev.toFixed(6)),
      worstCase: Number(percentile(outcomes, 1).toFixed(6)),
      bestCase: Number(percentile(outcomes, 99).toFixed(6)),
      numSimulations,
    }
  }

  private _emptyOutcome(numSimulations: number): SimulationOutcome {
    return {
      percentiles: { p5: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, p95: 0 },
      probabilityPositiveReturn: 0,
      probabilityLossGt10: 0,
      probabilityLossGt20: 0,
      probabilityLossGt30: 0,
      expectedValue: 0,
      standardDeviation: 0,
      worstCase: 0,
      bestCase: 0,
      numSimulations,
    }
  }
}
