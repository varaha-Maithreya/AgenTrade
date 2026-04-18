import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

export interface EntryExitResult {
  ticker:        string
  currentPrice:  number
  signal:        string

  // Entry points — where to consider buying
  entryPoints: {
    aggressive:  number  // buy right now if bullish conviction is high
    moderate:    number  // wait for this pullback level — best risk/reward
    conservative:number  // maximum patience entry — deepest support
    reasoning:   string
  }

  // Exit points — where to take profit or cut loss
  exitTargets: {
    t1:          number  // first profit target — partial exit here
    t2:          number  // second profit target — main exit
    t3:          number  // full target if momentum continues
    stopLoss:    number  // exit if wrong — hard stop
    trailingStop:number  // dynamic stop — follows price up
    reasoning:   string
  }

  // Risk/reward
  riskReward: {
    ratio:           number  // reward / risk (want > 2.0)
    riskPct:         number  // % loss if stopped out
    rewardPct:       number  // % gain to target 1
    positionSizing:  string  // suggestion based on conviction
  }

  // Context
  keyLevels: {
    support1:    number
    support2:    number
    resistance1: number
    resistance2: number
    sma20:       number | null
    sma50:       number | null
    week52High:  number | null
    week52Low:   number | null
  }

  confidence:  number  // 0-1 — how reliable are these levels
  method:      string  // which method was primarily used
  warnings:    string[]
  generatedAt: string
}

@Injectable()
export class EntryExitService {
  private readonly logger = new Logger(EntryExitService.name)

  constructor(private prisma: PrismaService) {}

  async calculate(ticker: string): Promise<EntryExitResult | null> {
    const t = ticker.toUpperCase()

    // Gather all data
    const [quote, technical, fundamental, multiFactorScore, priceHistory] =
      await Promise.all([
        this.prisma.stockQuote.findFirst({
          where: { ticker: t }, orderBy: { fetchedAt: 'desc' },
        }),
        this.prisma.technicalAnalysis.findFirst({
          where: { ticker: t }, orderBy: { date: 'desc' },
        }),
        this.prisma.fundamentalData.findUnique({ where: { ticker: t } }),
        this.prisma.multiFactorScore.findFirst({
          where: { ticker: t }, orderBy: { computedAt: 'desc' },
        }),
        this.prisma.priceHistory.findMany({
          where:   { ticker: t, interval: '1d' },
          orderBy: { date: 'desc' },
          take:    60,
        }),
      ])

    if (!quote || !priceHistory || priceHistory.length < 10) {
      return null
    }

    const price       = Number(quote.price || 0)
    const closes      = priceHistory.map(p => Number(p.close)).reverse()
    const highs        = priceHistory.map(p => Number(p.high)).reverse()
    const lows         = priceHistory.map(p => Number(p.low)).reverse()
    const rsi          = technical?.rsi14 ? Number(technical.rsi14) : 50
    const sma20        = technical?.sma20 ? Number(technical.sma20) : null
    const sma50        = technical?.sma50 ? Number(technical.sma50) : null
    const signal       = multiFactorScore?.finalLabel || 'WATCH'
    const score        = multiFactorScore?.finalScore || 50

    // ── Key levels calculation ─────────────────────────────
    const keyLevels = this.calculateKeyLevels(price, closes, highs, lows, sma20, sma50, quote)

    // ── Entry points ───────────────────────────────────────
    const entryPoints = this.calculateEntryPoints(price, signal, score, rsi, keyLevels, sma20)

    // ── Exit points ────────────────────────────────────────
    const exitTargets = this.calculateExitPoints(price, signal, score, keyLevels, sma20, priceHistory)

    // ── Risk/reward ────────────────────────────────────────
    const riskReward = this.calculateRiskReward(entryPoints.moderate, exitTargets.t1, exitTargets.stopLoss, score)

    // ── Warnings ───────────────────────────────────────────
    const warnings = this.generateWarnings(price, rsi, keyLevels, signal, technical, fundamental)

    // ── Confidence ─────────────────────────────────────────
    const confidence = this.calculateConfidence(priceHistory.length, technical, multiFactorScore)

    // ── Options Flow Sentiment ─────────────────────────────
    const optionsSentiment = await this.getOptionsSentiment(t)
    if (optionsSentiment.sentiment !== 'neutral') {
      warnings.push(`Options Flow: ${optionsSentiment.sentiment.toUpperCase()} conviction detected (Call/Put Ratio: ${optionsSentiment.ratio.toFixed(2)})`)
    }

    return {
      ticker:       t,
      currentPrice: price,
      signal,
      entryPoints,
      exitTargets,
      riskReward,
      keyLevels,
      confidence:   Math.min(0.98, confidence + (optionsSentiment.sentiment !== 'neutral' ? 0.05 : 0)),
      method:       this.determineMethod(rsi, sma20, price, signal),
      warnings,
      generatedAt:  new Date().toISOString(),
    }
  }

  private async getOptionsSentiment(ticker: string) {
    try {
      const snapshots = await this.prisma.optionsSnapshot.findMany({
        where: { ticker, fetchedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
        select: { type: true, volume: true }
      })

      if (snapshots.length === 0) return { sentiment: 'neutral', ratio: 1.0 }

      let callVol = 0
      let putVol = 0
      for (const s of snapshots) {
        if (s.type === 'call') callVol += Number(s.volume || 0)
        else if (s.type === 'put') putVol += Number(s.volume || 0)
      }

      const ratio = putVol > 0 ? callVol / putVol : callVol > 0 ? 5.0 : 1.0
      
      if (ratio > 2.0) return { sentiment: 'bullish', ratio }
      if (ratio < 0.5) return { sentiment: 'bearish', ratio }
      return { sentiment: 'neutral', ratio }
    } catch {
      return { sentiment: 'neutral', ratio: 1.0 }
    }
  }

  private calculateKeyLevels(
    price: number,
    closes: number[],
    highs: number[],
    lows: number[],
    sma20: number | null,
    sma50: number | null,
    quote: any,
  ) {
    const recent20Closes = closes.slice(-20)
    const recent20Highs  = highs.slice(-20)
    const recent20Lows   = lows.slice(-20)

    // Support levels — recent lows that held
    const sortedLows = [...recent20Lows].sort((a, b) => a - b)
    const support1   = this.round(sortedLows[Math.floor(sortedLows.length * 0.1)] || price * 0.95) // 10th percentile low
    const support2   = this.round(sortedLows[Math.floor(sortedLows.length * 0.05)] || price * 0.90) // 5th percentile low

    // Resistance levels — recent highs that were rejected
    const sortedHighs   = [...recent20Highs].sort((a, b) => b - a)
    const resistance1   = this.round(sortedHighs[Math.floor(sortedHighs.length * 0.1)] || price * 1.05)
    const resistance2   = this.round(sortedHighs[Math.floor(sortedHighs.length * 0.05)] || price * 1.10)

    return {
      support1,
      support2,
      resistance1,
      resistance2,
      sma20:      sma20 ? this.round(sma20) : null,
      sma50:      sma50 ? this.round(sma50) : null,
      week52High: quote?.week52High ? this.round(Number(quote.week52High)) : null,
      week52Low:  quote?.week52Low  ? this.round(Number(quote.week52Low))  : null,
    }
  }

  private calculateEntryPoints(
    price: number,
    signal: string,
    score: number,
    rsi: number,
    levels: any,
    sma20: number | null,
  ) {
    const isBullish = ['STRONG_BUY', 'BUY'].includes(signal)
    const isBearish = ['STRONG_SELL', 'SELL'].includes(signal)

    let aggressive:   number
    let moderate:     number
    let conservative: number
    let reasoning:    string

    if (isBullish) {
      aggressive   = this.round(price * 0.998)
      moderate     = sma20 && sma20 < price
        ? this.round(sma20 * 1.002)              
        : this.round(levels.support1 * 1.01)     
      conservative = this.round(levels.support1) 

      reasoning = rsi > 65
        ? `RSI at ${rsi.toFixed(0)} is elevated — aggressive entry carries more risk. Moderate entry at $${moderate} near SMA20 offers better risk/reward.`
        : rsi < 40
        ? `RSI at ${rsi.toFixed(0)} suggests oversold conditions — aggressive entry near current price $${price.toFixed(2)} is reasonable given the momentum signal.`
        : `Neutral RSI at ${rsi.toFixed(0)}. Moderate entry at $${moderate} near SMA20 provides good balance between capturing the move and managing downside.`

    } else if (isBearish) {
      aggressive   = this.round(price * 1.002)  
      moderate     = sma20 && sma20 > price
        ? this.round(sma20 * 0.998)
        : this.round(levels.resistance1 * 0.99)
      conservative = this.round(levels.resistance1)

      reasoning = `Bearish signal. If shorting: enter near resistance at $${moderate}. If avoiding: stay out until price reclaims SMA20 at $${sma20?.toFixed(2) || 'N/A'}.`

    } else {
      aggressive   = this.round(price)
      moderate     = sma20 ? this.round(sma20) : this.round(levels.support1)
      conservative = this.round(levels.support2)

      reasoning = `Neutral signal — no strong directional bias. If entering, wait for price to clearly break above resistance $${levels.resistance1} with volume before committing.`
    }

    return { aggressive, moderate, conservative, reasoning }
  }

  private calculateExitPoints(
    price: number,
    signal: string,
    score: number,
    levels: any,
    sma20: number | null,
    priceHistory: any[],
  ) {
    const isBullish = ['STRONG_BUY', 'BUY'].includes(signal)
    const atr       = this.calculateATR(priceHistory, 14) // Average True Range

    let t1:           number
    let t2:           number
    let t3:           number
    let stopLoss:     number
    let trailingStop: number
    let reasoning:    string

    if (isBullish) {
      t1 = this.round(Math.max(
        Math.min(levels.resistance1, price * 1.08),
        price * 1.03  
      ))

      t2 = this.round(Math.max(
        t1 * 1.03,         
        price * 1.10,           
        levels.resistance2,     
      ))

      t3 = this.round(Math.max(
        t2 * 1.05,                                        
        levels.week52High ? levels.week52High : price * 1.20,  
      ))

      const atrStop     = this.round(levels.support1 - (atr * 1.0))
      const percentStop = this.round(price * 0.90)  
      stopLoss = Math.max(atrStop, percentStop)     

      trailingStop = this.round(price - (atr * 2))

      reasoning = `Target 1 at $${t1} (resistance, partial exit 40-50%). Target 2 at $${t2} (main exit). Target 3 at $${t3} only if strong momentum continues. Stop at $${stopLoss} — below key support.`

    } else if (['STRONG_SELL', 'SELL'].includes(signal)) {
      t1           = this.round(levels.support1)
      t2           = this.round(levels.support2)
      t3           = levels.week52Low
        ? this.round(levels.week52Low)
        : this.round(price * 0.85)

      stopLoss     = this.round(Math.min(
        levels.resistance1 + (atr * 0.5),
        price * 1.06
      ))
      trailingStop = this.round(price + (atr * 2))

      reasoning = `Bearish targets: Support 1 at $${t1}, Support 2 at $${t2}. Cover/exit short if price closes above $${stopLoss}.`

    } else {
      t1           = this.round(levels.resistance1)
      t2           = this.round(price * 1.08)
      t3           = this.round(price * 1.15)
      stopLoss     = this.round(levels.support1)
      trailingStop = this.round(price - (atr * 1.5))

      reasoning = `Neutral signal — targets based on resistance levels. Risk is higher without a clear directional signal.`
    }

    return { t1, t2, t3, stopLoss, trailingStop, reasoning }
  }

  private calculateRiskReward(
    entryPrice: number,
    target: number,
    stop: number,
    score: number,
  ) {
    const risk    = Math.abs(entryPrice - stop)
    const reward  = Math.abs(target - entryPrice)
    const ratio   = risk > 0 ? Math.round((reward / risk) * 10) / 10 : 0
    const riskPct = Math.round((risk / entryPrice) * 1000) / 10
    const rewardPct = Math.round((reward / entryPrice) * 1000) / 10

    // Position sizing suggestion based on risk/reward and signal strength
    let positionSizing: string
    if (ratio >= 3 && score >= 75) {
      positionSizing = 'Full position (high conviction — R/R and signal both strong)'
    } else if (ratio >= 2 && score >= 65) {
      positionSizing = 'Half position — scale in if price confirms direction'
    } else if (ratio >= 1.5) {
      positionSizing = 'Quarter position — weak setup, size small'
    } else {
      positionSizing = 'Skip or very small — risk/reward is unfavourable'
    }

    return { ratio, riskPct, rewardPct, positionSizing }
  }

  private generateWarnings(
    price: number,
    rsi: number,
    levels: any,
    signal: string,
    technical: any,
    fundamental: any,
  ): string[] {
    const warnings: string[] = []

    if (rsi > 75) {
      warnings.push(`RSI ${rsi.toFixed(0)} is severely overbought — high reversal risk`)
    } else if (rsi > 70) {
      warnings.push(`RSI ${rsi.toFixed(0)} is overbought — consider waiting for pullback`)
    }

    if (rsi < 25) {
      warnings.push(`RSI ${rsi.toFixed(0)} extremely oversold — possible bounce but trend may continue down`)
    }

    if (levels.week52High && price > levels.week52High * 0.95) {
      warnings.push(`Price within 5% of 52-week high $${levels.week52High} — limited upside headroom`)
    }

    if (levels.week52Low && price < levels.week52Low * 1.05) {
      warnings.push(`Price within 5% of 52-week low $${levels.week52Low} — potential value but falling knife risk`)
    }

    if (fundamental?.peVsSector && Number(fundamental.peVsSector) > 0.5) {
      warnings.push(`Valuation 50%+ above sector average — expensive entry, less margin of safety`)
    }

    if (technical?.volumeRatio && Number(technical.volumeRatio) < 0.5) {
      warnings.push(`Very low volume — signal may lack conviction, wait for volume confirmation`)
    }

    if (signal === 'WATCH') {
      warnings.push(`No clear directional signal — entry/exit levels are estimates only`)
    }

    return warnings
  }

  private calculateConfidence(
    historyDays: number,
    technical: any,
    multiFactorScore: any,
  ): number {
    let confidence = 0.5

    if (historyDays >= 30) confidence += 0.15
    if (historyDays >= 60) confidence += 0.10
    if (technical)         confidence += 0.15
    if (multiFactorScore)  confidence += 0.10

    const score = multiFactorScore?.finalScore || 50
    if (score >= 70 || score <= 30) confidence += 0.10

    return Math.min(0.95, Math.round(confidence * 100) / 100)
  }

  private calculateATR(priceHistory: any[], period = 14): number {
    if (priceHistory.length < period + 1) return 0

    const recent = priceHistory.slice(0, period + 1).reverse()
    let totalTR = 0

    for (let i = 1; i < recent.length; i++) {
      const high  = Number(recent[i].high)
      const low   = Number(recent[i].low)
      const prevClose = Number(recent[i - 1].close)

      const tr = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low  - prevClose),
      )
      totalTR += tr
    }

    return totalTR / period
  }

  private determineMethod(rsi: number, sma20: number | null, price: number, signal: string): string {
    if (rsi < 30) return 'RSI oversold reversal'
    if (rsi > 70) return 'RSI overbought — caution'
    if (sma20 && Math.abs(price - sma20) / price < 0.02) return 'SMA20 bounce/break'
    if (signal === 'STRONG_BUY') return 'Multi-factor momentum'
    return 'Support/resistance levels'
  }

  private round(n: number): number {
    return Math.round(n * 100) / 100
  }
}