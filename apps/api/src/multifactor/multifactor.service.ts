import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class MultiFactorService {
  private readonly logger = new Logger(MultiFactorService.name)

  constructor(private prisma: PrismaService) {}

  async ensureMultiFactorScore(ticker: string) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    
    const existing = await this.prisma.multiFactorScore.findFirst({
      where: { ticker, date: today }
    })

    if (!existing) {
      const company = await this.prisma.company.findUnique({ where: { ticker } })
      if (company) {
        await this.computeScore(company.id, ticker)
      }
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_8PM)
  async computeAllScores() {
    this.logger.log('Computing multi-factor scores...')
    const companies = await this.prisma.company.findMany({
      where: { isActive: true },
      select: { id: true, ticker: true },
    })

    let count = 0
    for (const company of companies) {
      try {
        await this.computeScore(company.id, company.ticker)
        count++
      } catch (err) {
        this.logger.debug(`Multi-factor failed for ${company.ticker}: ${err.message}`)
      }
    }
    this.logger.log(`Multi-factor scores computed for ${count} companies`)
  }

  async computeScore(companyId: string, ticker: string): Promise<void> {
  const today = new Date()
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

  // Gather all factors in parallel
  const [latestSignal, technical, fundamental, quote] = await Promise.all([
    this.prisma.signal.findFirst({
      where:   { ticker, generatedAt: { gte: since } },
      orderBy: { score: 'desc' },
    }),
    this.prisma.technicalAnalysis.findFirst({
      where:   { ticker },
      orderBy: { date: 'desc' },
    }),
    this.prisma.fundamentalData.findUnique({ where: { ticker } }),
    this.prisma.stockQuote.findFirst({
      where:   { ticker },
      orderBy: { fetchedAt: 'desc' },
    }),
  ])

  // ── News score ─────────────────────────────────────────────
  // Default to 50 (neutral) if no signals today
  // This is correct — absence of news is not bearish, just unknown
  const newsScore = latestSignal?.score ?? 50
  const hasNewsData = latestSignal !== null

  // ── Technical score ────────────────────────────────────────
  // Computed from price history — completely independent of news
  // Default to 50 only if we have no price history at all
  const technicalScore = technical?.technicalScore ?? 50
  const hasTechnicalData = technical !== null

  // ── Candlestick score ──────────────────────────────────────
  // From today's candle pattern — independent of news
  const candleScore = this.candleToScore(technical?.candleSentiment)
  const hasCandleData = technical?.candlePattern !== null && technical?.candlePattern !== undefined

  // ── Volume score ───────────────────────────────────────────
  // Volume vs 20-day average × price direction — independent of news
  const volumeScore = this.volumeToScore(technical?.volumeRatio, quote)
  const hasVolumeData = technical?.volumeRatio !== null && technical?.volumeRatio !== undefined

  // ── Valuation score ────────────────────────────────────────
  // P/E vs sector peers — completely independent of news
  const valuationScore = fundamental?.valuationScore ?? 50
  const hasValuationData = fundamental !== null

  // ── Confidence — how many factors have real data ───────────
  // We track which factors are defaults vs real data
  const factorsWithData = [
    hasNewsData,
    hasTechnicalData,
    hasCandleData,
    hasVolumeData,
    hasValuationData,
  ].filter(Boolean).length

  // Need at least technical data to be worth computing
  // If we have nothing at all, skip this company
  if (!hasTechnicalData && !hasNewsData && !hasValuationData) {
    this.logger.debug(`${ticker}: skipping — no data available yet`)
    return
  }

  // ── Weighted combination ───────────────────────────────────
  // Weights redistribute if some factors are missing real data
  // When news is missing we give more weight to technical factors
  let finalScore: number

  if (hasTechnicalData && !hasNewsData) {
    // No news today — weight shifts to technical factors
    finalScore = Math.round(
      technicalScore * 0.40 +  // up from 0.25
      volumeScore    * 0.20 +  // up from 0.15
      candleScore    * 0.25 +  // up from 0.15
      valuationScore * 0.15    // same
      // newsScore excluded when no real news data
    )
  } else if (!hasTechnicalData && hasNewsData) {
    // No technical data — news carries more weight
    finalScore = Math.round(
      newsScore      * 0.60 +  // up from 0.30
      valuationScore * 0.40    // up from 0.15
    )
  } else {
    // Full calculation with all factors
    finalScore = Math.round(
      newsScore      * 0.30 +
      technicalScore * 0.25 +
      volumeScore    * 0.15 +
      candleScore    * 0.15 +
      valuationScore * 0.15
    )
  }

  const finalLabel =
    finalScore >= 80 ? 'STRONG_BUY'  :
    finalScore >= 65 ? 'BUY'         :
    finalScore >= 45 ? 'WATCH'       :
    finalScore >= 35 ? 'SELL'        : 'STRONG_SELL'

  // ── Confidence ─────────────────────────────────────────────
  const isBullish = finalScore >= 55
  const scores = [newsScore, technicalScore, volumeScore, candleScore, valuationScore]
  const agreeing = scores.filter(s => isBullish ? s >= 55 : s < 55).length
  const rawConfidence = Math.round((agreeing / scores.length) * 100) / 100

  // Reduce confidence when we are using default values
  const dataQualityPenalty = (5 - factorsWithData) * 0.05
  const confidence = Math.max(0.1, rawConfidence - dataQualityPenalty)

  // ── Explanation ────────────────────────────────────────────
  const parts: string[] = []

  if (hasNewsData) {
    parts.push(`News: ${newsScore >= 65 ? 'bullish' : newsScore <= 35 ? 'bearish' : 'neutral'} (${newsScore})`)
  } else {
    parts.push('News: no coverage today')
  }

  if (hasTechnicalData) {
    const rsiVal = Number(technical.rsi14)
    const rsiLabel = rsiVal < 30 ? 'oversold' : rsiVal > 70 ? 'overbought' : 'neutral'
    parts.push(`RSI: ${rsiVal.toFixed(0)} (${rsiLabel})`)

    if (technical.candlePattern && technical.candlePattern !== 'none') {
      parts.push(`Pattern: ${technical.candlePattern.replace(/_/g, ' ')}`)
    }

    if (technical.sma20 && quote?.price) {
      const aboveBelow = Number(quote.price) > Number(technical.sma20) ? 'above' : 'below'
      parts.push(`Price ${aboveBelow} SMA20 $${Number(technical.sma20).toFixed(0)}`)
    }
  } else {
    parts.push('Technical: no price history yet')
  }

  if (hasValuationData && fundamental?.peVsSector !== null) {
    const pePct = Math.round(Number(fundamental.peVsSector) * 100)
    parts.push(
      `Valuation: ${pePct > 0
        ? `${pePct}% above sector avg`
        : `${Math.abs(pePct)}% below sector avg`
      }`
    )
  }

  // ── Conflict detection ─────────────────────────────────────
  const conflicts: string[] = []

  if (hasNewsData && hasTechnicalData) {
    if (newsScore >= 65 && Number(technical.rsi14) > 70) {
      conflicts.push('News bullish but RSI overbought')
    }
    if (newsScore <= 35 && Number(technical.rsi14) < 30) {
      conflicts.push('News bearish but RSI oversold — possible reversal')
    }
  }

  if (hasNewsData && hasValuationData && fundamental?.peVsSector !== null) {
    if (newsScore >= 65 && Number(fundamental.peVsSector) > 0.5) {
      conflicts.push('Bullish signal but stock 50%+ above sector P/E')
    }
  }

  if (hasTechnicalData && Number(technical.volumeRatio) < 0.4) {
    conflicts.push('Very low volume — signal may not have conviction')
  }

  // ── Data quality note ──────────────────────────────────────
  // Tell the user which factors are real vs defaults
  const missingFactors: string[] = []
  if (!hasNewsData)      missingFactors.push('news')
  if (!hasTechnicalData) missingFactors.push('technical')
  if (!hasValuationData) missingFactors.push('valuation')
  if (missingFactors.length > 0) {
    parts.push(`Note: ${missingFactors.join(', ')} using defaults`)
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

  await this.prisma.multiFactorScore.upsert({
    where: {
      ticker_date: { ticker, date: today },
    },
    create: {
      companyId, ticker, date: today,
      newsScore, technicalScore,
      volumeScore, candleScore, valuationScore,
      finalScore, finalLabel, confidence,
      explanation:       parts.join(' · '),
      conflictingFactors:conflicts.length > 0 ? conflicts.join('; ') : null,
      computedAt:        new Date(),
      expiresAt,
    },
    update: {
      newsScore, technicalScore,
      volumeScore, candleScore, valuationScore,
      finalScore, finalLabel, confidence,
      explanation:       parts.join(' · '),
      conflictingFactors:conflicts.length > 0 ? conflicts.join('; ') : null,
      computedAt:        new Date(),
      expiresAt,
    },
  })

  this.logger.debug(
    `${ticker}: score ${finalScore} (${finalLabel}) — ` +
    `${factorsWithData}/5 real factors — conf: ${confidence.toFixed(2)}`
  )
}

  private candleToScore(sentiment?: string | null): number {
    if (sentiment === 'bullish') return 75
    if (sentiment === 'bearish') return 25
    return 50
  }

  private volumeToScore(volumeRatio?: number | null, quote?: any): number {
    if (!volumeRatio) return 50
    const priceUp = quote?.changePct > 0

    // High volume + price up = strong confirmation = bullish
    if (volumeRatio > 2.0 && priceUp)  return 85
    // High volume + price down = strong selling = bearish
    if (volumeRatio > 2.0 && !priceUp) return 20
    // Normal volume
    if (volumeRatio > 1.0 && priceUp)  return 65
    if (volumeRatio > 1.0 && !priceUp) return 40
    // Low volume = weak signal
    return 50
  }

  async getMultiFactorScore(ticker: string) {
    return this.prisma.multiFactorScore.findFirst({
      where:   { ticker },
      orderBy: { computedAt: 'desc' },
    })
  }

  async getTopMultiFactorScores(limit = 20) {
    const since = new Date(Date.now() - 48 * 60 * 60 * 1000)
    return this.prisma.multiFactorScore.findMany({
      where:   { computedAt: { gte: since } },
      orderBy: { finalScore: 'desc' },
      take:    limit,
    })
  }
}