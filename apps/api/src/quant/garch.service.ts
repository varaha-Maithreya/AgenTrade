import { Injectable, Logger } from '@nestjs/common'
import { PriceService } from '../prices/price.service'

function toIsoDate(value: string | Date): string {
  return new Date(value).toISOString().split('T')[0]
}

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
  history: Array<{ date: string; annualizedVol: number }>
  lastUpdated: string
  parameters: { omega: number; alpha: number; beta: number }
  computationRange: { startDate: string; endDate: string }
}

type GarchAnalyzeOptions = {
  lookbackDays?: number
  startDate?: string
  endDate?: string
  omega?: number
  alpha?: number
  beta?: number
}

@Injectable()
export class GarchService {
  private readonly logger = new Logger(GarchService.name)
  private static readonly MIN_OBSERVATIONS = 60

  constructor(private priceService: PriceService) {}

  async analyze(
    ticker: string,
    lookbackDaysOrOptions: number | GarchAnalyzeOptions = 252,
  ): Promise<GarchResult> {
    const options = typeof lookbackDaysOrOptions === 'number'
      ? { lookbackDays: lookbackDaysOrOptions }
      : lookbackDaysOrOptions
    const lookbackDays = options.lookbackDays ?? 252
    const history = await this.priceService.getPriceHistory(ticker, lookbackDays)
    
    if (history.length < GarchService.MIN_OBSERVATIONS) {
      throw new Error(`Insufficient data for GARCH: need at least ${GarchService.MIN_OBSERVATIONS} days, got ${history.length}`)
    }

    // Sort ascending for recursive calculation
    const sorted = [...history].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    const startTime = options.startDate ? new Date(options.startDate).getTime() : Number.NEGATIVE_INFINITY
    const endTime = options.endDate ? new Date(options.endDate).getTime() : Number.POSITIVE_INFINITY
    const filtered = sorted.filter((point) => {
      const timestamp = new Date(point.date).getTime()
      return timestamp >= startTime && timestamp <= endTime
    })

    if (filtered.length < GarchService.MIN_OBSERVATIONS) {
      throw new Error(
        `Insufficient data in date range for GARCH: need at least ${GarchService.MIN_OBSERVATIONS} days, got ${filtered.length}`,
      )
    }

    const prices = filtered.map(p => Number(p.close))
    const returns: number[] = []
    for (let i = 1; i < prices.length; i++) {
      returns.push(Math.log(prices[i] / prices[i - 1]))
    }
    
    if (returns.length < GarchService.MIN_OBSERVATIONS) {
      throw new Error(`Insufficient return data: ${returns.length} valid returns`)
    }

    const squaredReturns = returns.map(r => r * r)
    const sampleVariance = squaredReturns.reduce((a, b) => a + b, 0) / squaredReturns.length
    
    const estimated = this.estimateGarchParams(returns, squaredReturns, sampleVariance)
    const alpha = Math.max(0.01, Math.min(options.alpha ?? estimated.alpha, 0.4))
    const beta = Math.max(0.5, Math.min(options.beta ?? estimated.beta, Math.max(0.5, 0.995 - alpha)))
    const omega = Math.max(1e-8, Math.min(options.omega ?? estimated.omega, 0.01))
    const params = { omega, alpha, beta }
    const conditionalVol = this.simulateConditionalVolatility(returns, params)
    const currentVol = conditionalVol[conditionalVol.length - 1]
    const annualizedVol = currentVol * Math.sqrt(252)
    
    const longRunVar = params.omega / Math.max(1e-6, 1 - params.alpha - params.beta)
    const annualizedLongRun = Math.sqrt(longRunVar) * Math.sqrt(252)
    
    let volatilityRegime: 'LOW' | 'NORMAL' | 'HIGH' = 'NORMAL'
    if (annualizedVol < annualizedLongRun * 0.7) volatilityRegime = 'LOW'
    else if (annualizedVol > annualizedLongRun * 1.5) volatilityRegime = 'HIGH'
    
    const forecast5d = this.forecastVolatility(params, currentVol, 5)
    const forecast20d = this.forecastVolatility(params, currentVol, 20)
    const historySeries = conditionalVol.map((value, index) => ({
      date: toIsoDate(filtered[index + 1].date),
      annualizedVol: Math.round(value * Math.sqrt(252) * 10000) / 10000,
    }))
    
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
      conditionalVolatility: conditionalVol.map(v => Math.round(v * 10000) / 10000),
      history: historySeries,
      lastUpdated: new Date().toISOString(),
      parameters: params,
      computationRange: {
        startDate: toIsoDate(filtered[0].date),
        endDate: toIsoDate(filtered[filtered.length - 1].date),
      },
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
