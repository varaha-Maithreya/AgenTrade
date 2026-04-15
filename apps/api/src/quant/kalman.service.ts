import { Injectable, Logger } from '@nestjs/common'
import { PriceService } from '../prices/price.service'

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
}

@Injectable()
export class KalmanService {
  private readonly logger = new Logger(KalmanService.name)

  constructor(private priceService: PriceService) {}

  async analyze(ticker: string, lookbackDays = 90): Promise<KalmanResult> {
    const history = await this.priceService.getPriceHistory(ticker, lookbackDays)
    
    if (history.length < 10) {
      throw new Error(`Insufficient data for Kalman: need at least 10 days, got ${history.length}`)
    }

    const sorted = [...history].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    const closes = sorted.map(p => Number(p.close))
    const dates = sorted.map(p => new Date(p.date).toISOString().split('T')[0])
    
    const kalmanResult = this.applyKalmanFilter(closes, dates)
    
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
    }
  }

  private applyKalmanFilter(observations: number[], dates: string[]) {
    // x: state (price), p: error covariance
    // q: process noise, r: measurement noise
    let x = observations[0]
    let p = 1.0
    const q = 0.05
    const r = 2.0
    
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
      history: history.slice(-20),
    }
  }
}
