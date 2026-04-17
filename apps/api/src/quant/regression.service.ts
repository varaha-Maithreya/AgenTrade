import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

export interface RegressionResult {
  ticker:        string
  lookbackDays:  number
  forecastDays:  number
  confidenceLevel: number
  // OLS parameters
  slope:         number  // daily drift in log-price space
  intercept:     number
  rSquared:      number  // goodness of fit 0-1
  stdError:      number  // standard error of residuals
  // Current state
  currentPrice:  number
  // Forecast — indexed by day offset from today
  forecast: Array<{
    day:          number
    date:         string
    price:        number  // median forecast price
    upper95:       number  // 95% upper confidence bound
    lower95:       number  // 95% lower confidence bound
  }>
  // Trend summary
  dailyDriftPct: number  // expected daily % change
  annualizedPct: number  // annualized drift %
  trendDirection: 'up' | 'down' | 'flat'
  rSquaredLabel:  string  // 'strong' | 'moderate' | 'weak'
}

@Injectable()
export class RegressionService {
  private readonly logger = new Logger(RegressionService.name)

  constructor(private prisma: PrismaService) {}

  private confidenceToCriticalValue(confidenceLevel: number): number {
    if (confidenceLevel >= 99) return 2.576
    if (confidenceLevel >= 98) return 2.326
    if (confidenceLevel >= 95) return 1.96
    if (confidenceLevel >= 90) return 1.645
    return 1.282
  }

  async forecast(ticker: string, lookbackDays = 90, forecastDays = 30, confidenceLevel = 95): Promise<RegressionResult> {
    const t = ticker.toUpperCase()
    const clampedConfidenceLevel = Math.max(80, Math.min(Math.round(confidenceLevel), 99))

    // Fetch historical prices
    const prices = await this.prisma.priceHistory.findMany({
      where:   { ticker: t, interval: '1d' },
      orderBy: { date: 'desc' },
      take:    lookbackDays,
    })

    if (prices.length < 20) {
      throw new Error(`Insufficient price history for ${t}. Need at least 20 days.`)
    }

    // Use log prices for OLS — ensures positive forecasts
    const orderedPrices = [...prices].sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime())
    const n = orderedPrices.length
    const logPrices = orderedPrices.map(p => Math.log(p.close))
    const xs = Array.from({ length: n }, (_, i) => i)

    // OLS: slope = Cov(x,y) / Var(x), intercept = mean(y) - slope * mean(x)
    const xMean = (n - 1) / 2
    const yMean = logPrices.reduce((s, v) => s + v, 0) / n

    let covXY = 0, varX = 0
    for (let i = 0; i < n; i++) {
      covXY += (xs[i] - xMean) * (logPrices[i] - yMean)
      varX  += (xs[i] - xMean) ** 2
    }

    const slope     = varX > 0 ? covXY / varX : 0
    const intercept = yMean - slope * xMean

    // Residuals + R²
    let ssTot = 0, ssRes = 0
    for (let i = 0; i < n; i++) {
      const predicted = slope * xs[i] + intercept
      ssTot += (logPrices[i] - yMean) ** 2
      ssRes += (logPrices[i] - predicted) ** 2
    }
    const rSquared = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0
    const stdError  = Math.sqrt(ssRes / Math.max(n - 2, 1))

    const currentPrice = orderedPrices[n - 1].close

    const tCrit = this.confidenceToCriticalValue(clampedConfidenceLevel)

    // Forecast: extend the regression line forward
    const forecast: RegressionResult['forecast'] = []
    const today = new Date()
    for (let d = 1; d <= forecastDays; d++) {
      const xForecast   = n - 1 + d
      const logForecast = slope * xForecast + intercept
      // Prediction interval widens with distance: SE * sqrt(1 + 1/n + (x - xmean)^2 / varX)
      const piMultiplier = stdError * Math.sqrt(1 + 1 / n + ((xForecast - xMean) ** 2) / (varX || 1))
      const forecastDate = new Date(today)
      forecastDate.setDate(today.getDate() + d)

      forecast.push({
        day:     d,
        date:    forecastDate.toISOString().split('T')[0],
        price:   Math.exp(logForecast),
        upper95: Math.exp(logForecast + tCrit * piMultiplier),
        lower95: Math.exp(logForecast - tCrit * piMultiplier),
      })
    }

    const dailyDriftPct  = (Math.exp(slope) - 1) * 100
    const annualizedPct  = (Math.exp(slope * 252) - 1) * 100

    return {
      ticker: t,
      lookbackDays: n,
      forecastDays,
      confidenceLevel: clampedConfidenceLevel,
      slope,
      intercept,
      rSquared,
      stdError,
      currentPrice,
      forecast,
      dailyDriftPct,
      annualizedPct,
      trendDirection: slope > 0.0005 ? 'up' : slope < -0.0005 ? 'down' : 'flat',
      rSquaredLabel: rSquared >= 0.7 ? 'strong' : rSquared >= 0.4 ? 'moderate' : 'weak',
    }
  }
}
