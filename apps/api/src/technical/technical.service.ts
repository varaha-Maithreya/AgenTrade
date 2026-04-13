import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class TechnicalService {
  private readonly logger = new Logger(TechnicalService.name)

  constructor(private prisma: PrismaService) {}

  // Run technical analysis on all companies once per day after market close
  async ensureTechnicalAnalysis(ticker: string) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    
    const existing = await this.prisma.technicalAnalysis.findFirst({
      where: { ticker, date: today }
    })

    if (!existing) {
      const company = await this.prisma.company.findUnique({ where: { ticker } })
      if (company) {
        await this.analyzeCompany(company.id, ticker)
      }
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_7PM)
  async runDailyAnalysis() {
    this.logger.log('Running technical analysis on all companies...')
    const companies = await this.prisma.company.findMany({
      where: { isActive: true },
      select: { id: true, ticker: true },
    })

    let count = 0
    for (const company of companies) {
      try {
        await this.analyzeCompany(company.id, company.ticker)
        count++
      } catch (err) {
        this.logger.warn(`Technical analysis failed for ${company.ticker}: ${err.message}`)
      }
    }
    this.logger.log(`Technical analysis complete — ${count} companies analyzed`)
  }

  async analyzeCompany(companyId: string, ticker: string): Promise<void> {
    // Get last 60 days of price history
    // AFTER — takes newest 60 rows then reverses to oldest-first for math
  const historyDesc = await this.prisma.priceHistory.findMany({
    where:   { ticker, interval: '1d' },
    orderBy: { date: 'desc' },  // newest first
    take:    60,                 // take 60 most recent days
    })
    const history = historyDesc.reverse()  // reverse to oldest-first for indicator math
    if (history.length < 20) {
      this.logger.debug(`Not enough history for ${ticker} (${history.length} days)`)
      return
    }

    const closes  = history.map(h => Number(h.close))
    const highs   = history.map(h => Number(h.high))
    const lows    = history.map(h => Number(h.low))
    const volumes = history.map(h => Number(h.volume))
    const opens   = history.map(h => Number(h.open))

    // ── Moving Averages ────────────────────────────────────
    const sma20 = this.sma(closes, 20)
    const sma50 = history.length >= 50 ? this.sma(closes, 50) : null
    const ema12 = this.ema(closes, 12)
    const ema26 = this.ema(closes, 26)

    // ── RSI ────────────────────────────────────────────────
    const rsi14 = this.rsi(closes, 14)

    // ── MACD ───────────────────────────────────────────────
    const macdLine   = ema12 - ema26
    const macdSignal = this.ema(closes.slice(-9).map(() => macdLine), 9)
    const macdHist   = macdLine - macdSignal

    // ── Bollinger Bands ────────────────────────────────────
    const bb = this.bollingerBands(closes, 20)

    // ── Volume Analysis ────────────────────────────────────
    const avgVolume20 = this.sma(volumes, 20)
    const todayVolume = volumes[volumes.length - 1]
    const volumeRatio = avgVolume20 > 0 ? todayVolume / avgVolume20 : 1

    // ── Candlestick Pattern ────────────────────────────────
    const lastIdx  = history.length - 1
    const candle   = this.detectCandlePattern(
      opens[lastIdx],  highs[lastIdx],
      lows[lastIdx],   closes[lastIdx],
      opens[lastIdx - 1], closes[lastIdx - 1],
    )

    // ── Technical Score (0-100) ────────────────────────────
    const technicalScore = this.computeTechnicalScore({
      rsi14, macdHist, sma20,
      currentPrice: closes[lastIdx],
      sma50,
      volumeRatio,
      candleSentiment: candle.sentiment,
    })

    const technicalLabel =
      technicalScore >= 80 ? 'strong_buy'  :
      technicalScore >= 65 ? 'buy'         :
      technicalScore >= 45 ? 'neutral'     :
      technicalScore >= 35 ? 'sell'        : 'strong_sell'
    
      const today = new Date()
    today.setHours(0, 0, 0, 0)  // normalize to midnight
    
    // Save to database
    await this.prisma.technicalAnalysis.upsert({
      where: {
        ticker_date: {
          ticker,
          date: today,
        },
      },
      create: {
        companyId, ticker,
        date:    today,
        sma20, sma50, ema12, ema26,
        rsi14:   Math.round(rsi14 * 100) / 100,
        macd:    Math.round(macdLine * 1000) / 1000,
        macdSignal: Math.round(macdSignal * 1000) / 1000,
        macdHist:   Math.round(macdHist * 1000) / 1000,
        bbUpper:    bb.upper,
        bbMiddle:   bb.middle,
        bbLower:    bb.lower,
        volumeRatio: Math.round(volumeRatio * 100) / 100,
        candlePattern:   candle.pattern,
        candleSentiment: candle.sentiment,
        technicalScore:  Math.round(technicalScore),
        technicalLabel,
      },
      update: {
        sma20, sma50, ema12, ema26,
        rsi14:   Math.round(rsi14 * 100) / 100,
        macd:    Math.round(macdLine * 1000) / 1000,
        macdSignal: Math.round(macdSignal * 1000) / 1000,
        macdHist:   Math.round(macdHist * 1000) / 1000,
        bbUpper:    bb.upper,
        bbMiddle:   bb.middle,
        bbLower:    bb.lower,
        volumeRatio: Math.round(volumeRatio * 100) / 100,
        candlePattern:   candle.pattern,
        candleSentiment: candle.sentiment,
        technicalScore:  Math.round(technicalScore),
        technicalLabel,
      },
    })
  }

  // ── Math Functions ─────────────────────────────────────────

  private sma(values: number[], period: number): number {
    if (values.length < period) return values[values.length - 1]
    const slice = values.slice(-period)
    return slice.reduce((a, b) => a + b, 0) / period
  }

  private ema(values: number[], period: number): number {
    if (values.length === 0) return 0
    const k = 2 / (period + 1)
    let ema = values[0]
    for (let i = 1; i < values.length; i++) {
      ema = values[i] * k + ema * (1 - k)
    }
    return ema
  }

  private rsi(closes: number[], period: number): number {
    // RSI = 100 - (100 / (1 + RS))
    // RS = average gain / average loss over period
    if (closes.length < period + 1) return 50

    const changes = closes.slice(1).map((c, i) => c - closes[i])
    const recentChanges = changes.slice(-period)

    const gains  = recentChanges.filter(c => c > 0)
    const losses = recentChanges.filter(c => c < 0).map(c => Math.abs(c))

    const avgGain = gains.length  > 0 ? gains.reduce((a, b)  => a + b, 0) / period : 0
    const avgLoss = losses.length > 0 ? losses.reduce((a, b) => a + b, 0) / period : 0

    if (avgLoss === 0) return 100
    const rs  = avgGain / avgLoss
    return 100 - (100 / (1 + rs))
  }

  private bollingerBands(closes: number[], period: number) {
    const middle = this.sma(closes, period)
    const slice  = closes.slice(-period)
    const variance = slice.reduce((sum, val) => sum + Math.pow(val - middle, 2), 0) / period
    const stdDev = Math.sqrt(variance)
    return {
      upper:  Math.round((middle + 2 * stdDev) * 100) / 100,
      middle: Math.round(middle * 100) / 100,
      lower:  Math.round((middle - 2 * stdDev) * 100) / 100,
    }
  }

  private detectCandlePattern(
    open: number, high: number, low: number, close: number,
    prevOpen: number, prevClose: number,
  ): { pattern: string; sentiment: string } {
    const body    = Math.abs(close - open)
    const range   = high - low
    const isGreen = close > open

    // Doji — tiny body, price ended where it started = indecision
    if (range > 0 && body / range < 0.1) {
      return { pattern: 'doji', sentiment: 'neutral' }
    }

    // Hammer — small body at top, long lower wick = buyers rejected low prices
    const lowerWick = Math.min(open, close) - low
    const upperWick = high - Math.max(open, close)
    if (lowerWick > body * 2 && upperWick < body * 0.5 && isGreen) {
      return { pattern: 'hammer', sentiment: 'bullish' }
    }

    // Shooting star — small body at bottom, long upper wick = sellers rejected high prices
    if (upperWick > body * 2 && lowerWick < body * 0.5 && !isGreen) {
      return { pattern: 'shooting_star', sentiment: 'bearish' }
    }

    // Bullish engulfing — today's green candle completely covers yesterday's red candle
    const prevIsRed = prevClose < prevOpen
    if (isGreen && prevIsRed && open < prevClose && close > prevOpen) {
      return { pattern: 'engulfing_bull', sentiment: 'bullish' }
    }

    // Bearish engulfing — today's red candle completely covers yesterday's green candle
    const prevIsGreen = prevClose > prevOpen
    if (!isGreen && prevIsGreen && open > prevClose && close < prevOpen) {
      return { pattern: 'engulfing_bear', sentiment: 'bearish' }
    }

    // Strong green candle — simple bullish day
    if (isGreen && body / range > 0.7) {
      return { pattern: 'strong_bull', sentiment: 'bullish' }
    }

    // Strong red candle — simple bearish day
    if (!isGreen && body / range > 0.7) {
      return { pattern: 'strong_bear', sentiment: 'bearish' }
    }

    return { pattern: 'none', sentiment: 'neutral' }
  }

  private computeTechnicalScore(inputs: {
    rsi14: number
    macdHist: number
    sma20: number
    currentPrice: number
    sma50: number | null
    volumeRatio: number
    candleSentiment: string
  }): number {
    let score = 50 // start neutral

    // RSI contribution (±20 points)
    if      (inputs.rsi14 < 30) score += 20  // oversold = bullish opportunity
    else if (inputs.rsi14 < 45) score += 10
    else if (inputs.rsi14 > 70) score -= 20  // overbought = caution
    else if (inputs.rsi14 > 60) score -= 8

    // MACD histogram contribution (±15 points)
    if      (inputs.macdHist > 0.5)  score += 15  // strong bullish momentum
    else if (inputs.macdHist > 0)    score += 8
    else if (inputs.macdHist < -0.5) score -= 15
    else if (inputs.macdHist < 0)    score -= 8

    // Price vs moving averages (±10 points)
    if (inputs.currentPrice > inputs.sma20) score += 5
    else score -= 5
    if (inputs.sma50 && inputs.currentPrice > inputs.sma50) score += 5
    else if (inputs.sma50) score -= 5

    // Candlestick pattern (±10 points)
    if      (inputs.candleSentiment === 'bullish') score += 10
    else if (inputs.candleSentiment === 'bearish') score -= 10

    // Volume confirmation (±5 points)
    if      (inputs.volumeRatio > 2.0) score += 5   // high volume confirms move
    else if (inputs.volumeRatio < 0.5) score -= 3   // low volume = weak move

    return Math.max(0, Math.min(100, score))
  }

  async getLatestAnalysis(ticker: string) {
    return this.prisma.technicalAnalysis.findFirst({
      where:   { ticker },
      orderBy: { date: 'desc' },
    })
  }
}