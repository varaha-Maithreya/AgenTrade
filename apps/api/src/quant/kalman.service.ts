import { Injectable, Logger } from '@nestjs/common'
import { PriceService } from '../prices/price.service'

function toIsoDate(value: string | Date): string {
  return new Date(value).toISOString().split('T')[0]
}

export interface KalmanResult {
  ticker: string
  latestPrice: number
  lastPrice?: number
  filteredPrice: number
  trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  velocity: number
  uncertainty: number
  confidence: number
  signalToNoise?: number
  history: { date: string; actual: number; filtered: number }[]
  lastUpdated: string
  parameters: { q: number; r: number }
  computationRange: { startDate: string; endDate: string }
}

@Injectable()
export class KalmanService {
  private readonly logger = new Logger(KalmanService.name)

  constructor(private priceService: PriceService) {}

  async analyze(
    ticker: string,
    options?: {
      lookbackDays?: number
      processNoise?: number
      measurementNoise?: number
      startDate?: string
      endDate?: string
    }
  ): Promise<KalmanResult> {
    // Use defaults if not provided
    const lookbackDays = options?.lookbackDays ?? 90
    const q = options?.processNoise ?? 0.05
    const r = options?.measurementNoise ?? 2.0

    const history = await this.priceService.getPriceHistory(ticker, lookbackDays)
    
    if (history.length < 10) {
      throw new Error(`Insufficient data for Kalman: need at least 10 days, got ${history.length}`)
    }

    const sorted = [...history].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

    // Filter by date range if provided
    let filtered = sorted
    let computeStartDate = sorted[0].date
    let computeEndDate = sorted[sorted.length - 1].date

    if (options?.startDate || options?.endDate) {
      const startTime = options?.startDate ? new Date(options.startDate).getTime() : 0
      const endTime = options?.endDate ? new Date(options.endDate).getTime() : Date.now()

      filtered = sorted.filter(p => {
        const t = new Date(p.date).getTime()
        return t >= startTime && t <= endTime
      })

      if (filtered.length < 10) {
        throw new Error(
          `Insufficient data in date range: need at least 10 days, got ${filtered.length}`
        )
      }

      computeStartDate = filtered[0].date
      computeEndDate = filtered[filtered.length - 1].date
    }

    const closes = filtered.map(p => Number(p.close))
    const dates = filtered.map(p => new Date(p.date).toISOString().split('T')[0])
    
    const kalmanResult = this.applyKalmanFilter(closes, dates, q, r)
    
    const velocity = kalmanResult.velocity
    let trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL'
    if (velocity > 0.001) trend = 'BULLISH'
    else if (velocity < -0.001) trend = 'BEARISH'

    return {
      ticker: ticker.toUpperCase(),
      latestPrice: closes[closes.length - 1],
      lastPrice: closes[closes.length - 1],
      filteredPrice: Math.round(kalmanResult.filteredValue * 100) / 100,
      trend,
      velocity: Math.round(velocity * 10000) / 10000,
      uncertainty: Math.round(kalmanResult.errorCovariance * 1000) / 1000,
      confidence: Math.max(0, Math.min(1, 1 - kalmanResult.errorCovariance / 10)),
      signalToNoise: Math.round((Math.abs(velocity) / Math.max(kalmanResult.errorCovariance, 0.0001)) * 100) / 100,
      history: kalmanResult.history,
      lastUpdated: new Date().toISOString(),
      parameters: { q, r },
      computationRange: {
        startDate: toIsoDate(computeStartDate),
        endDate: toIsoDate(computeEndDate),
      },
    }
  }

  private applyKalmanFilter(observations: number[], dates: string[], q = 0.05, r = 2.0) {
    // x: state (price), p: error covariance
    // q: process noise, r: measurement noise
    let x = observations[0]
    let p = 1.0
    
    const history: { date: string; actual: number; filtered: number }[] = []
    let lastX = x

    for (let i = 0; i < observations.length; i++) {
      const z = observations[i]
      
      // Predict
      p = p + q
      
      // Update
      const k = p / (p + r)
      x = x + k * (z - x)
      p = (1 - k) * p
      
      history.push({
        date: dates[i],
        actual: z,
        filtered: Math.round(x * 100) / 100,
      })
      
      if (i === observations.length - 2) lastX = x
    }

    return {
      filteredValue: x,
      errorCovariance: p,
      velocity: x - lastX,
      history: history,
    }
  }
}
