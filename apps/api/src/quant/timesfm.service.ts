import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'

/**
 * TimesFM (Time-series Foundation Model) - Google Research
 * 
 * This service provides zero-shot forecasting by calling the
 * specialized Python NLP/Quant service.
 */
@Injectable()
export class TimesFMService {
  private readonly logger = new Logger(TimesFMService.name)
  private readonly nlpUrl: string

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    this.nlpUrl = this.config.get('NLP_SERVICE_URL') || 'http://nlp:8000'
  }

  async forecast(ticker: string, horizon = 32) {
    const symbol = ticker.toUpperCase()

    try {
      this.logger.log(`Requesting TimesFM forecast for ${symbol} (horizon=${horizon})`)
      
      const response = await axios.post(`${this.nlpUrl}/timesfm/forecast`, {
        ticker: symbol,
        horizon,
        context_length: 128
      }, { timeout: 30000 })

      if (response.data.error) {
        throw new Error(response.data.error)
      }

      return response.data
    } catch (err: any) {
      this.logger.warn(`TimesFM failure for ${symbol}: ${err.message}. Using local fallback forecast.`)
      return this.buildFallbackForecast(symbol, horizon, err.message)
    }
  }

  private async buildFallbackForecast(ticker: string, horizon: number, reason: string) {
    const prices = await this.prisma.priceHistory.findMany({
      where: { ticker, interval: '1d' },
      orderBy: { date: 'desc' },
      take: 128,
    })

    if (prices.length < 20) {
      throw new Error(`TimesFM unavailable and insufficient local price history for ${ticker}`)
    }

    const orderedPrices = [...prices].sort(
      (left, right) => new Date(left.date).getTime() - new Date(right.date).getTime(),
    )
    const closes = orderedPrices.map((row) => row.close)
    const latestPrice = closes[closes.length - 1]
    const lookback = Math.min(closes.length - 1, 20)
    const returns: number[] = []

    for (let index = closes.length - lookback; index < closes.length; index++) {
      const previous = closes[index - 1]
      const current = closes[index]

      if (previous > 0) {
        returns.push((current - previous) / previous)
      }
    }

    const drift = returns.length > 0
      ? returns.reduce((sum, value) => sum + value, 0) / returns.length
      : 0
    const variance = returns.length > 1
      ? returns.reduce((sum, value) => sum + (value - drift) ** 2, 0) / (returns.length - 1)
      : 0
    const dailyVol = Math.sqrt(Math.max(variance, 0))

    let projectedPrice = latestPrice
    const forecast = Array.from({ length: horizon }, (_, offset) => {
      const step = offset + 1
      projectedPrice *= (1 + drift)
      const band = latestPrice * Math.max(dailyVol, 0.01) * Math.sqrt(step) * 1.96

      return {
        step,
        price: Number(projectedPrice.toFixed(2)),
        upper: Number((projectedPrice + band).toFixed(2)),
        lower: Number((projectedPrice - band).toFixed(2)),
        confidence: Number(Math.max(0.35, 0.8 - offset * 0.01).toFixed(3)),
      }
    })

    return {
      ticker,
      model: 'timesfm-fallback-drift',
      horizon,
      forecast,
      metrics: {
        institutional_confidence: 0.45,
        context_used: orderedPrices.length,
        inference_engine: 'local-fallback',
      },
      warning: `TimesFM unavailable; using local fallback forecast (${reason}).`,
    }
  }
}
