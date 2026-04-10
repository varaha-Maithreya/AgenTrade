import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Prior probability mapping for signal labels.
 *
 * These represent the initial belief that a signal with a given label
 * will be correct (i.e., the price will move in the predicted direction).
 * Values are based on historical market research and serve as starting
 * points before any observations are collected.
 */
const LABEL_PRIORS: Record<string, number> = {
  STRONG_BUY: 0.75,
  BUY: 0.60,
  WATCH: 0.50,
  SELL: 0.60,
  STRONG_SELL: 0.75,
}

/**
 * Default starting weights for signal scoring components.
 * These are the baseline weights used before any learning adjustments.
 */
const DEFAULT_WEIGHTS: Record<string, number> = {
  sentiment: 0.35,
  relevance: 0.2,
  sourceTrust: 0.2,
  novelty: 0.15,
  velocity: 0.1,
}

/**
 * Bayesian Conviction Updating Service
 *
 * Implements Bayesian updating for signal accuracy tracking using Bayes' theorem:
 *
 *   P(H|E) = P(E|H) × P(H) / P(E)
 *
 * Where:
 *   P(H)    = prior probability (initial belief about signal accuracy)
 *   P(E|H)  = likelihood (probability of evidence given the hypothesis)
 *   P(E)    = marginal probability of the evidence
 *   P(H|E)  = posterior probability (updated belief after observing evidence)
 *
 * In practice, we use a simplified beta-binomial conjugate model:
 *
 *   posterior = (α + correct) / (α + β + total)
 *
 * Where α and β are pseudo-counts derived from the prior, and
 * correct/total are observed outcomes.
 *
 * The system tracks accuracy at four levels:
 *   - Per-ticker: Some tickers may have more predictable signals
 *   - Per-label: STRONG_BUY signals may be more accurate than BUY
 *   - Per-source: Some news sources produce more reliable signals
 *   - Per-sector: Some sectors may be more sentiment-driven
 *
 * After enough observations (min 20), the system suggests weight
 * adjustments to improve overall signal scoring accuracy.
 */
@Injectable()
export class BayesianService {
  private readonly logger = new Logger(BayesianService.name)
  private readonly MIN_OBSERVATIONS = 20

  constructor(private prisma: PrismaService) {}

  /**
   * Daily Bayesian learning update.
   *
   * Runs at 6 AM daily. Evaluates all signals that are old enough
   * to have a known outcome (7+ days), updates posterior probabilities
   * using Bayes' theorem, and computes suggested weight adjustments.
   */
  @Cron('0 6 * * *')
  async runBayesianUpdate(): Promise<void> {
    this.logger.log('Running daily Bayesian learning update...')

    // Get signals from 7-14 days ago (enough time for price movement to manifest)
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000)
    const fourteenDaysAgo = new Date(Date.now() - 14 * 86400000)

    const signals = await this.prisma.signal.findMany({
      where: {
        generatedAt: { gte: fourteenDaysAgo, lte: sevenDaysAgo },
      },
      include: {
        company: {
          select: {
            sector: { select: { name: true, slug: true } },
          },
        },
        article: {
          select: { sourceName: true },
        },
      },
    })

    if (!signals.length) {
      this.logger.log('No signals to evaluate for Bayesian update')
      return
    }

    let evaluated = 0
    let correct = 0

    for (const signal of signals) {
      const outcome = await this.evaluateSignalOutcome(signal)
      if (outcome === null) continue

      evaluated++
      if (outcome.correct) correct++

      // Update tracking for each category
      await this.updateCategory('label', signal.label, outcome.correct)
      await this.updateCategory('ticker', signal.ticker, outcome.correct)
      await this.updateCategory('source', signal.article.sourceName, outcome.correct)

      const sectorName = signal.company?.sector?.slug ?? 'unknown'
      await this.updateCategory('sector', sectorName, outcome.correct)
    }

    // After updating all categories, compute suggested weights
    await this.computeSuggestedWeights()

    const accuracy = evaluated > 0 ? ((correct / evaluated) * 100).toFixed(1) : '0.0'
    this.logger.log(`Bayesian update complete: ${accuracy}% accuracy (${correct}/${evaluated} signals)`)
  }

  /**
   * Evaluate whether a signal was correct by comparing its predicted
   * direction to the actual price movement over the signal's lifetime.
   *
   * A BUY/STRONG_BUY signal is correct if price increased by > 0.5%.
   * A SELL/STRONG_SELL signal is correct if price decreased by > 0.5%.
   * A WATCH signal is correct if price moved < 1% in either direction.
   */
  private async evaluateSignalOutcome(signal: {
    id: string
    ticker: string
    label: string
    generatedAt: Date
    priceAtSignal: number | null
  }): Promise<{ correct: boolean; priceChange: number } | null> {
    const signalDate = new Date(signal.generatedAt)
    const checkDate = new Date(signalDate.getTime() + 7 * 86400000)

    const [priceAtSignal, priceNow] = await Promise.all([
      signal.priceAtSignal
        ? { close: signal.priceAtSignal }
        : this.prisma.priceHistory.findFirst({
            where: {
              ticker: signal.ticker,
              date: { gte: signalDate, lte: new Date(signalDate.getTime() + 86400000) },
            },
            orderBy: { date: 'asc' },
          }),
      this.prisma.priceHistory.findFirst({
        where: {
          ticker: signal.ticker,
          date: { gte: checkDate, lte: new Date(checkDate.getTime() + 86400000) },
        },
        orderBy: { date: 'desc' },
      }),
    ])

    if (!priceAtSignal || !priceNow) return null

    const closeAtSignal = Number(priceAtSignal.close)
    const closeNow = Number(priceNow.close)

    if (closeAtSignal <= 0) return null

    const priceChange = (closeNow - closeAtSignal) / closeAtSignal

    let correct: boolean
    const label = signal.label.toUpperCase()

    if (label === 'STRONG_BUY' || label === 'BUY') {
      correct = priceChange > 0.005
    } else if (label === 'STRONG_SELL' || label === 'SELL') {
      correct = priceChange < -0.005
    } else {
      // WATCH: correct if price stayed relatively flat
      correct = Math.abs(priceChange) < 0.01
    }

    return { correct, priceChange }
  }

  /**
   * Update Bayesian tracking for a specific category.
   *
   * Uses beta-binomial conjugate updating:
   *
   *   posterior = (α + correct) / (α + β + n)
   *
   * Where:
   *   α = priorAccuracy × 10 (pseudo-successes from prior)
   *   β = (1 - priorAccuracy) × 10 (pseudo-failures from prior)
   *   n = total observations
   *
   * The factor of 10 controls how quickly the prior is overwhelmed
   * by data. Higher values = prior has more influence.
   */
  private async updateCategory(
    category: string,
    categoryValue: string,
    correct: boolean,
  ): Promise<void> {
    const existing = await this.prisma.signalLearning.findUnique({
      where: { category_categoryValue: { category, categoryValue } },
    })

    const priorAccuracy = existing?.priorAccuracy ?? this.getDefaultPrior(category, categoryValue)
    const totalObs = (existing?.totalObservations ?? 0) + 1
    const correctPred = (existing?.correctPredictions ?? 0) + (correct ? 1 : 0)

    // Beta-binomial conjugate update
    // α = prior × 10, β = (1 - prior) × 10
    const alpha = priorAccuracy * 10
    const beta = (1 - priorAccuracy) * 10

    /**
     * Posterior accuracy using beta-binomial conjugate:
     *
     *   posterior = (α + successes) / (α + β + total)
     *
     * This smoothly blends the prior belief with observed data.
     * As observations increase, the posterior converges to the
     * empirical accuracy rate.
     */
    const posteriorAccuracy = (alpha + correctPred) / (alpha + beta + totalObs)

    const currentWeight = existing?.currentWeight ?? this.getDefaultWeight(category, categoryValue)

    await this.prisma.signalLearning.upsert({
      where: { category_categoryValue: { category, categoryValue } },
      create: {
        category,
        categoryValue,
        priorAccuracy,
        posteriorAccuracy,
        totalObservations: totalObs,
        correctPredictions: correctPred,
        currentWeight,
        suggestedWeight: currentWeight,
      },
      update: {
        posteriorAccuracy,
        totalObservations: totalObs,
        correctPredictions: correctPred,
        lastUpdated: new Date(),
      },
    })
  }

  /**
   * Compute suggested weights based on posterior accuracy.
   *
   * The idea: components that have historically been more predictive
   * should receive higher weights in the scoring formula.
   *
   * Weight suggestion formula:
   *
   *   suggestedWeight_i = accuracy_i / Σ(accuracy_j)
   *
   * This normalizes accuracies into a probability distribution
   * that can be used as weights. Weights are bounded to [0.05, 0.50]
   * to prevent any single component from dominating or vanishing.
   */
  private async computeSuggestedWeights(): Promise<void> {
    const labelLearnings = await this.prisma.signalLearning.findMany({
      where: { category: 'label' },
    })

    if (labelLearnings.length === 0) return

    // Compute suggested weights for labels based on posterior accuracy
    const totalAccuracy = labelLearnings.reduce(
      (sum, l) => sum + Math.max(l.posteriorAccuracy, 0.01),
      0,
    )

    for (const learning of labelLearnings) {
      const rawWeight = learning.posteriorAccuracy / totalAccuracy
      const clampedWeight = Math.max(0.05, Math.min(0.5, rawWeight))

      await this.prisma.signalLearning.update({
        where: {
          category_categoryValue: {
            category: learning.category,
            categoryValue: learning.categoryValue,
          },
        },
        data: { suggestedWeight: clampedWeight },
      })
    }

    // Also compute suggested weights for scoring components
    await this.computeComponentWeights()
  }

  /**
   * Compute suggested weights for signal scoring components
   * (sentiment, relevance, sourceTrust, novelty, velocity).
   *
   * Uses the accuracy of each component's signals to suggest
   * optimal weights. Components that produce more accurate
   * signals get higher suggested weights.
   */
  private async computeComponentWeights(): Promise<void> {
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

    const signals = await this.prisma.signal.findMany({
      where: {
        generatedAt: { gte: thirtyDaysAgo, lte: sevenDaysAgo },
      },
      select: {
        sentimentComponent: true,
        relevanceComponent: true,
        sourceTrustComponent: true,
        noveltyComponent: true,
        velocityComponent: true,
        label: true,
        ticker: true,
        generatedAt: true,
      },
    })

    if (signals.length < this.MIN_OBSERVATIONS) return

    const componentAccuracy: Record<string, { correct: number; total: number }> = {
      sentiment: { correct: 0, total: 0 },
      relevance: { correct: 0, total: 0 },
      sourceTrust: { correct: 0, total: 0 },
      novelty: { correct: 0, total: 0 },
      velocity: { correct: 0, total: 0 },
    }

    for (const signal of signals) {
      const signalDate = new Date(signal.generatedAt)
      const checkDate = new Date(signalDate.getTime() + 7 * 86400000)

      const priceNow = await this.prisma.priceHistory.findFirst({
        where: {
          ticker: signal.ticker,
          date: { gte: checkDate, lte: new Date(checkDate.getTime() + 86400000) },
        },
        orderBy: { date: 'desc' },
      })

      if (!priceNow) continue

      const priceAtSignal = await this.prisma.priceHistory.findFirst({
        where: {
          ticker: signal.ticker,
          date: { gte: signalDate, lte: new Date(signalDate.getTime() + 86400000) },
        },
        orderBy: { date: 'asc' },
      })

      if (!priceAtSignal) continue

      const closeAtSignal = Number(priceAtSignal.close)
      const closeNow = Number(priceNow.close)
      if (closeAtSignal <= 0) continue

      const priceChange = (closeNow - closeAtSignal) / closeAtSignal
      const label = signal.label.toUpperCase()
      const wasCorrect =
        (label === 'STRONG_BUY' || label === 'BUY')
          ? priceChange > 0.005
          : (label === 'STRONG_SELL' || label === 'SELL')
            ? priceChange < -0.005
            : Math.abs(priceChange) < 0.01

      // Check each component: if component > 0.5, it contributed positively
      const components = [
        { key: 'sentiment', value: Number(signal.sentimentComponent) },
        { key: 'relevance', value: Number(signal.relevanceComponent) },
        { key: 'sourceTrust', value: Number(signal.sourceTrustComponent) },
        { key: 'novelty', value: Number(signal.noveltyComponent) },
        { key: 'velocity', value: Number(signal.velocityComponent) },
      ]

      for (const comp of components) {
        if (comp.value > 0.5) {
          componentAccuracy[comp.key].total++
          if (wasCorrect) componentAccuracy[comp.key].correct++
        }
      }
    }

    // Compute suggested weights
    const totalAcc = Object.values(componentAccuracy).reduce(
      (sum, c) => sum + (c.total > 0 ? c.correct / c.total : 0.5),
      0,
    )

    for (const [component, stats] of Object.entries(componentAccuracy)) {
      const accuracy = stats.total > 0 ? stats.correct / stats.total : 0.5
      const rawWeight = accuracy / totalAcc
      const clampedWeight = Math.max(0.05, Math.min(0.5, rawWeight))

      await this.prisma.signalLearning.upsert({
        where: {
          category_categoryValue: {
            category: 'component',
            categoryValue: component,
          },
        },
        create: {
          category: 'component',
          categoryValue: component,
          priorAccuracy: DEFAULT_WEIGHTS[component] ?? 0.2,
          posteriorAccuracy: accuracy,
          totalObservations: stats.total,
          correctPredictions: stats.correct,
          currentWeight: DEFAULT_WEIGHTS[component] ?? 0.2,
          suggestedWeight: clampedWeight,
        },
        update: {
          posteriorAccuracy: accuracy,
          totalObservations: stats.total,
          correctPredictions: stats.correct,
          suggestedWeight: clampedWeight,
          lastUpdated: new Date(),
        },
      })
    }
  }

  /**
   * Get the default prior accuracy for a category.
   */
  private getDefaultPrior(category: string, categoryValue: string): number {
    if (category === 'label') {
      return LABEL_PRIORS[categoryValue] ?? 0.5
    }
    return 0.55 // Slightly optimistic default prior
  }

  /**
   * Get the default weight for a category.
   */
  private getDefaultWeight(category: string, categoryValue: string): number {
    if (category === 'component') {
      return DEFAULT_WEIGHTS[categoryValue] ?? 0.2
    }
    if (category === 'label') {
      return LABEL_PRIORS[categoryValue] ?? 0.5
    }
    return 0.2
  }

  /**
   * Get Bayesian learning data for a specific category.
   */
  async getLearningData(category?: string): Promise<SignalLearningData[]> {
    const where = category ? { category } : {}

    const data = await this.prisma.signalLearning.findMany({
      where,
      orderBy: [{ totalObservations: 'desc' }],
    })

    return data.map((d) => ({
      category: d.category,
      categoryValue: d.categoryValue,
      priorAccuracy: d.priorAccuracy,
      posteriorAccuracy: d.posteriorAccuracy,
      totalObservations: d.totalObservations,
      correctPredictions: d.correctPredictions,
      empiricalAccuracy:
        d.totalObservations > 0 ? d.correctPredictions / d.totalObservations : null,
      currentWeight: d.currentWeight,
      suggestedWeight: d.suggestedWeight,
      lastUpdated: d.lastUpdated,
      hasEnoughData: d.totalObservations >= this.MIN_OBSERVATIONS,
    }))
  }

  /**
   * Get a summary of Bayesian learning across all categories.
   */
  async getSummary(): Promise<BayesianSummary> {
    const allData = await this.prisma.signalLearning.findMany()

    const byCategory: Record<string, { total: number; correct: number; count: number }> = {}
    for (const d of allData) {
      if (!byCategory[d.category]) {
        byCategory[d.category] = { total: 0, correct: 0, count: 0 }
      }
      byCategory[d.category].total += d.totalObservations
      byCategory[d.category].correct += d.correctPredictions
      byCategory[d.category].count++
    }

    const categorySummaries = Object.entries(byCategory).map(([category, stats]) => ({
      category,
      totalObservations: stats.total,
      totalCorrect: stats.correct,
      aggregateAccuracy: stats.total > 0 ? stats.correct / stats.total : 0,
      trackedItems: stats.count,
    }))

    const componentWeights = allData
      .filter((d) => d.category === 'component')
      .map((d) => ({
        component: d.categoryValue,
        currentWeight: d.currentWeight,
        suggestedWeight: d.suggestedWeight,
        posteriorAccuracy: d.posteriorAccuracy,
        hasEnoughData: d.totalObservations >= this.MIN_OBSERVATIONS,
      }))

    return {
      totalObservations: allData.reduce((sum, d) => sum + d.totalObservations, 0),
      totalCorrect: allData.reduce((sum, d) => sum + d.correctPredictions, 0),
      categories: categorySummaries,
      componentWeights,
    }
  }

  /**
   * Get the posterior accuracy for a specific category value.
   * Returns the default prior if no data exists.
   */
  async getPosteriorAccuracy(
    category: string,
    categoryValue: string,
  ): Promise<number> {
    const data = await this.prisma.signalLearning.findUnique({
      where: { category_categoryValue: { category, categoryValue } },
    })

    if (!data) return this.getDefaultPrior(category, categoryValue)
    return data.posteriorAccuracy
  }

  /**
   * Get suggested weight adjustments for signal scoring components.
   * Only returns adjustments when there's enough data.
   */
  async getWeightRecommendations(): Promise<WeightRecommendation[]> {
    const components = await this.prisma.signalLearning.findMany({
      where: { category: 'component' },
    })

    return components.map((c) => ({
      component: c.categoryValue,
      currentWeight: c.currentWeight,
      suggestedWeight: c.suggestedWeight,
      posteriorAccuracy: c.posteriorAccuracy,
      totalObservations: c.totalObservations,
      hasEnoughData: c.totalObservations >= this.MIN_OBSERVATIONS,
      adjustment: c.suggestedWeight - c.currentWeight,
    }))
  }

  /**
   * Reset learning data for a category (useful for testing or re-initialization).
   */
  async resetCategory(category: string): Promise<{ deleted: number }> {
    const result = await this.prisma.signalLearning.deleteMany({
      where: { category },
    })
    this.logger.log(`Reset ${result.count} learning entries for category: ${category}`)
    return { deleted: result.count }
  }

  /**
   * Manually update a category with an observation.
   * Useful for integration with external evaluation systems.
   */
  async recordObservation(
    category: string,
    categoryValue: string,
    correct: boolean,
  ): Promise<void> {
    await this.updateCategory(category, categoryValue, correct)
  }
}

export interface SignalLearningData {
  category: string
  categoryValue: string
  priorAccuracy: number
  posteriorAccuracy: number
  totalObservations: number
  correctPredictions: number
  empiricalAccuracy: number | null
  currentWeight: number
  suggestedWeight: number
  lastUpdated: Date
  hasEnoughData: boolean
}

export interface BayesianSummary {
  totalObservations: number
  totalCorrect: number
  categories: {
    category: string
    totalObservations: number
    totalCorrect: number
    aggregateAccuracy: number
    trackedItems: number
  }[]
  componentWeights: {
    component: string
    currentWeight: number
    suggestedWeight: number
    posteriorAccuracy: number
    hasEnoughData: boolean
  }[]
}

export interface WeightRecommendation {
  component: string
  currentWeight: number
  suggestedWeight: number
  posteriorAccuracy: number
  totalObservations: number
  hasEnoughData: boolean
  adjustment: number
}
