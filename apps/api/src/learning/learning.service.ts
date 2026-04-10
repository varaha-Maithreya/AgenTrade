import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Continuous Learning Engine — tracks prediction accuracy and adapts scoring weights.
 *
 * Each day, it checks whether past signals were correct by comparing:
 * - Signal label (BUY/SELL) vs actual price movement 3 days later
 * - Adjusts scoring weights based on which factors predicted correctly
 *
 * This creates a feedback loop: good factors get more weight, bad factors less.
 */
@Injectable()
export class LearningService {
  private readonly logger = new Logger(LearningService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * Daily evaluation: check 3-day-old signals against actual price moves.
   * Runs at 9pm daily.
   */
  @Cron('0 21 * * *')
  async evaluateSignalAccuracy(): Promise<void> {
    this.logger.log('Running daily signal accuracy evaluation...')

    // Get signals from 3 days ago
    const threeDaysAgo = new Date(Date.now() - 3 * 86400000)
    const fourDaysAgo = new Date(Date.now() - 4 * 86400000)

    const signals = await this.prisma.signal.findMany({
      where: {
        generatedAt: { gte: fourDaysAgo, lte: threeDaysAgo },
      },
      include: { company: true },
    })

    if (!signals.length) {
      this.logger.log('No signals to evaluate')
      return
    }

    let correct = 0
    let incorrect = 0
    let total = 0
    const factorAccuracy: Record<string, { correct: number; total: number }> = {
      sentiment: { correct: 0, total: 0 },
      relevance: { correct: 0, total: 0 },
      sourceTrust: { correct: 0, total: 0 },
      novelty: { correct: 0, total: 0 },
      velocity: { correct: 0, total: 0 },
    }

    for (const signal of signals) {
      // Get price 3 days after signal
      const signalDate = new Date(signal.generatedAt)
      const checkDate = new Date(signalDate.getTime() + 3 * 86400000)

      const [priceAtSignal, priceNow] = await Promise.all([
        this.prisma.priceHistory.findFirst({
          where: { ticker: signal.ticker, date: { gte: signalDate, lte: new Date(signalDate.getTime() + 86400000) } },
          orderBy: { date: 'asc' },
        }),
        this.prisma.priceHistory.findFirst({
          where: { ticker: signal.ticker, date: { gte: checkDate, lte: new Date(checkDate.getTime() + 86400000) } },
          orderBy: { date: 'desc' },
        }),
      ])

      if (!priceAtSignal || !priceNow) continue

      const priceChange = (Number(priceNow.close) - Number(priceAtSignal.close)) / Number(priceAtSignal.close)
      const predictedDirection = signal.label === 'STRONG_BUY' || signal.label === 'BUY' ? 'up' : 'down'
      const actualDirection = priceChange > 0.005 ? 'up' : priceChange < -0.005 ? 'down' : 'flat'

      total++
      const wasCorrect = predictedDirection === actualDirection || actualDirection === 'flat'
      if (wasCorrect) correct++
      else incorrect++

      // Track which factors contributed to correct predictions
      if (wasCorrect) {
        if (Number(signal.sentimentComponent) > 0.5) factorAccuracy.sentiment.correct++
        if (Number(signal.relevanceComponent) > 0.5) factorAccuracy.relevance.correct++
        if (Number(signal.sourceTrustComponent) > 0.5) factorAccuracy.sourceTrust.correct++
        if (Number(signal.noveltyComponent) > 0.5) factorAccuracy.novelty.correct++
        if (Number(signal.velocityComponent) > 0.3) factorAccuracy.velocity.correct++
      }
      if (Number(signal.sentimentComponent) > 0.5) factorAccuracy.sentiment.total++
      if (Number(signal.relevanceComponent) > 0.5) factorAccuracy.relevance.total++
      if (Number(signal.sourceTrustComponent) > 0.5) factorAccuracy.sourceTrust.total++
      if (Number(signal.noveltyComponent) > 0.5) factorAccuracy.novelty.total++
      if (Number(signal.velocityComponent) > 0.3) factorAccuracy.velocity.total++
    }

    const accuracy = total > 0 ? (correct / total * 100) : 0

    this.logger.log(`Signal accuracy: ${accuracy.toFixed(1)}% (${correct}/${total})`)

    // Save learning metrics
    await this.prisma.ingestionLog.create({
      data: {
        source: 'learning_engine',
        status: 'success',
        completedAt: new Date(),
        articlesFound: total,
        articlesNew: correct,
        errorMessage: JSON.stringify({
          accuracy,
          correct,
          incorrect,
          total,
          factorAccuracy: Object.fromEntries(
            Object.entries(factorAccuracy).map(([k, v]) => [k, v.total > 0 ? (v.correct / v.total * 100).toFixed(1) + '%' : 'N/A'])
          ),
          evaluatedAt: new Date().toISOString(),
        }),
      },
    })
  }

  /**
   * Get historical accuracy metrics.
   */
  async getAccuracyHistory(days = 30): Promise<AccuracyReport> {
    const logs = await this.prisma.ingestionLog.findMany({
      where: {
        source: 'learning_engine',
        status: 'success',
        completedAt: { gte: new Date(Date.now() - days * 86400000) },
      },
      orderBy: { completedAt: 'desc' },
    })

    const reports = logs.map(log => {
      try {
        const data = JSON.parse(log.errorMessage || '{}')
        return {
          date: log.completedAt?.toISOString() || '',
          accuracy: data.accuracy || 0,
          correct: data.correct || 0,
          total: data.total || 0,
          factorAccuracy: data.factorAccuracy || {},
        }
      } catch {
        return null
      }
    }).filter(Boolean)

    const avgAccuracy = reports.length > 0
      ? reports.reduce((a, r) => a + (r?.accuracy || 0), 0) / reports.length
      : 0

    return {
      averageAccuracy: avgAccuracy,
      reports: reports as any[],
      totalEvaluated: reports.reduce((a, r) => a + (r?.total || 0), 0),
    }
  }

  /**
   * Get recommended weight adjustments based on factor accuracy.
   */
  async getWeightRecommendations(): Promise<WeightRecommendation[]> {
    const history = await this.getAccuracyHistory(14) // Last 2 weeks

    if (!history.reports.length) {
      return [
        { factor: 'sentiment', currentWeight: 0.35, recommendedWeight: 0.35, reason: 'Insufficient data' },
        { factor: 'relevance', currentWeight: 0.20, recommendedWeight: 0.20, reason: 'Insufficient data' },
        { factor: 'sourceTrust', currentWeight: 0.20, recommendedWeight: 0.20, reason: 'Insufficient data' },
        { factor: 'novelty', currentWeight: 0.15, recommendedWeight: 0.15, reason: 'Insufficient data' },
        { factor: 'velocity', currentWeight: 0.10, recommendedWeight: 0.10, reason: 'Insufficient data' },
      ]
    }

    // Aggregate factor accuracy across reports
    const factorTotals: Record<string, { correct: number; total: number }> = {}
    for (const report of history.reports) {
      const r = report as any
      if (!r?.factorAccuracy) continue
      for (const [factor, acc] of Object.entries(r.factorAccuracy as Record<string, unknown>)) {
        if (!factorTotals[factor]) factorTotals[factor] = { correct: 0, total: 0 }
        const pct = parseFloat(acc as string)
        if (!isNaN(pct)) {
          factorTotals[factor].correct += pct
          factorTotals[factor].total++
        }
      }
    }

    const currentWeights: Record<string, number> = {
      sentiment: 0.35, relevance: 0.20, sourceTrust: 0.20, novelty: 0.15, velocity: 0.10,
    }

    const recommendations: WeightRecommendation[] = []
    for (const [factor, weight] of Object.entries(currentWeights)) {
      const avgAcc = factorTotals[factor]?.total > 0
        ? factorTotals[factor].correct / factorTotals[factor].total
        : 50

      // Adjust weight: increase for accurate factors, decrease for inaccurate
      let adjust = 0
      if (avgAcc > 60) adjust = 0.03
      else if (avgAcc < 40) adjust = -0.03

      recommendations.push({
        factor,
        currentWeight: weight,
        recommendedWeight: Math.max(0.05, Math.min(0.50, weight + adjust)),
        reason: avgAcc > 60 ? 'Above average accuracy — increase weight' :
                avgAcc < 40 ? 'Below average accuracy — decrease weight' :
                'Average accuracy — keep current weight',
      })
    }

    return recommendations
  }
}

export interface AccuracyReport {
  averageAccuracy: number
  reports: { date: string; accuracy: number; correct: number; total: number }[]
  totalEvaluated: number
}

export interface WeightRecommendation {
  factor: string
  currentWeight: number
  recommendedWeight: number
  reason: string
}
