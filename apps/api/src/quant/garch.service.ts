import { Injectable, Logger } from '@nestjs/common'
import { PriceService } from '../prices/price.service'

export interface GarchResult {
  ticker: string
  omega: number
  alpha: number
  beta: number
  currentVol: number
  annualizedVol: number
  longRunVol: number
  volatilityRegime: 'LOW' | 'NORMAL' | 'HIGH'
  regime?: 'LOW' | 'NORMAL' | 'HIGH'
  forecastNextDay?: number
  forecast5d: number[]
  forecast20d: number[]
  conditionalVolatility: number[]
  lastUpdated: string
}

@Injectable()
export class GarchService {
  private readonly logger = new Logger(GarchService.name)

  constructor(private priceService: PriceService) {}

  async analyze(ticker: string, lookbackDays = 252): Promise<GarchResult> {
    const history = await this.priceService.getPriceHistory(ticker, lookbackDays)
    
    if (history.length < 60) {
      throw new Error(`Insufficient data for GARCH: need at least 60 days, got ${history.length}`)
    }

    // Sort ascending for recursive calculation
    const sorted = [...history].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    const prices = sorted.map(p => Number(p.close))
    const returns: number[] = []
    for (let i = 1; i < prices.length; i++) {
      returns.push(Math.log(prices[i] / prices[i - 1]))
    }
    
    if (returns.length < 60) {
      throw new Error(`Insufficient return data: ${returns.length} valid returns`)
    }

    const squaredReturns = returns.map(r => r * r)
    const sampleVariance = squaredReturns.reduce((a, b) => a + b, 0) / squaredReturns.length
    
    const params = this.estimateGarchParams(returns, squaredReturns, sampleVariance)
    const conditionalVol = this.simulateConditionalVolatility(returns, params)
    const currentVol = conditionalVol[conditionalVol.length - 1]
    const annualizedVol = currentVol * Math.sqrt(252)
    
    const longRunVar = params.omega / (1 - params.alpha - params.beta)
    const annualizedLongRun = Math.sqrt(longRunVar) * Math.sqrt(252)
    
    let volatilityRegime: 'LOW' | 'NORMAL' | 'HIGH' = 'NORMAL'
    if (annualizedVol < annualizedLongRun * 0.7) volatilityRegime = 'LOW'
    else if (annualizedVol > annualizedLongRun * 1.5) volatilityRegime = 'HIGH'
    
    const forecast5d = this.forecastVolatility(params, currentVol, 5)
    const forecast20d = this.forecastVolatility(params, currentVol, 20)
    
    return {
      ticker: ticker.toUpperCase(),
      omega: params.omega,
      alpha: params.alpha,
      beta: params.beta,
      currentVol: Math.round(currentVol * 10000) / 10000,
      annualizedVol: Math.round(annualizedVol * 10000) / 10000,
      longRunVol: Math.round(annualizedLongRun * 10000) / 10000,
      volatilityRegime,
      regime: volatilityRegime,
      forecastNextDay: Math.round(forecast5d[0] * Math.sqrt(252) * 10000) / 10000,
      forecast5d: forecast5d.map(v => Math.round(v * 10000) / 10000),
      forecast20d: forecast20d.map(v => Math.round(v * 10000) / 10000),
      conditionalVolatility: conditionalVol.slice(-20).map(v => Math.round(v * 10000) / 10000),
      lastUpdated: new Date().toISOString(),
    }
  }

  private estimateGarchParams(returns: number[], squaredReturns: number[], sampleVariance: number): { omega: number; alpha: number; beta: number } {
    const omega = sampleVariance * 0.05
    const alpha = 0.1
    const beta = 0.85
    return { omega, alpha, beta }
  }

  private simulateConditionalVolatility(returns: number[], params: { omega: number; alpha: number; beta: number }): number[] {
    const n = returns.length
    const variance = new Array(n).fill(params.omega / (1 - params.alpha - params.beta))
    for (let i = 1; i < n; i++) {
      variance[i] = params.omega + params.alpha * (returns[i-1] ** 2) + params.beta * variance[i - 1]
    }
    return variance.map(v => Math.sqrt(v))
  }

  private forecastVolatility(params: { omega: number; alpha: number; beta: number }, currentVol: number, horizon: number): number[] {
    const forecasts: number[] = []
    let variance = currentVol * currentVol
    for (let h = 1; h <= horizon; h++) {
      const expectedVariance = params.omega + (params.alpha + params.beta) * variance
      forecasts.push(Math.sqrt(expectedVariance))
      variance = expectedVariance
    }
    return forecasts
  }
}
