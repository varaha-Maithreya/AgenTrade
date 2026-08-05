import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../../prisma/prisma.service'

export type RuleType =
  | 'signal_score_above'
  | 'price_above'
  | 'price_below'
  | 'rsi_below'
  | 'rsi_above'
  | 'volume_spike'
  | 'multi_factor_above'
  | 'correlation_break'

export interface CreateRuleDto {
  name: string
  ticker?: string
  ruleType: RuleType
  threshold: number
  ticker2?: string
  isActive?: boolean
  cooldownMin?: number
}

export interface UpdateRuleDto {
  name?: string
  ticker?: string
  ruleType?: RuleType
  threshold?: number
  ticker2?: string
  isActive?: boolean
  cooldownMin?: number
}

/**
 * Custom Alert Rules Engine
 *
 * Evaluates user-defined alert conditions against live market data.
 * Rules are checked every 5 minutes via cron job and also triggered
 * on each ingestion cycle and price update.
 *
 * Supported rule types:
 * - signal_score_above: Alert when any signal score exceeds threshold
 * - price_above / price_below: Alert when price crosses a level
 * - rsi_below / rsi_above: Alert on RSI threshold breaches
 * - volume_spike: Alert when volume > N× average
 * - multi_factor_above: Alert when multi-factor score exceeds threshold
 * - correlation_break: Alert when correlation between two tickers breaks threshold
 */
@Injectable()
export class RulesService {
  private readonly logger = new Logger(RulesService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * Create a new alert rule.
   */
  async createRule(dto: CreateRuleDto) {
    return this.prisma.alertRule.create({
      data: {
        name: dto.name,
        ticker: dto.ticker?.toUpperCase() ?? null,
        ruleType: dto.ruleType,
        threshold: dto.threshold,
        ticker2: dto.ticker2?.toUpperCase() ?? null,
        isActive: dto.isActive ?? true,
        cooldownMin: dto.cooldownMin ?? 60,
      },
    })
  }

  /**
   * Update an existing alert rule.
   */
  async updateRule(id: string, dto: UpdateRuleDto) {
    const data: Record<string, unknown> = {}
    if (dto.name !== undefined) data.name = dto.name
    if (dto.ticker !== undefined) data.ticker = dto.ticker?.toUpperCase() ?? null
    if (dto.ruleType !== undefined) data.ruleType = dto.ruleType
    if (dto.threshold !== undefined) data.threshold = dto.threshold
    if (dto.ticker2 !== undefined) data.ticker2 = dto.ticker2?.toUpperCase() ?? null
    if (dto.isActive !== undefined) data.isActive = dto.isActive
    if (dto.cooldownMin !== undefined) data.cooldownMin = dto.cooldownMin

    return this.prisma.alertRule.update({ where: { id }, data })
  }

  /**
   * Delete an alert rule.
   */
  async deleteRule(id: string) {
    return this.prisma.alertRule.delete({ where: { id } })
  }

  /**
   * Get all alert rules, optionally filtered.
   */
  async getRules(filters?: { ticker?: string; isActive?: boolean; ruleType?: RuleType }) {
    const where: Record<string, unknown> = {}
    if (filters?.ticker) where.ticker = filters.ticker.toUpperCase()
    if (filters?.isActive !== undefined) where.isActive = filters.isActive
    if (filters?.ruleType) where.ruleType = filters.ruleType

    return this.prisma.alertRule.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
    })
  }

  /**
   * Get a single rule by ID.
   */
  async getRule(id: string) {
    return this.prisma.alertRule.findUnique({ where: { id } })
  }

  /**
   * Toggle a rule's active state.
   */
  async toggleRule(id: string) {
    const rule = await this.prisma.alertRule.findUnique({ where: { id } })
    if (!rule) throw new Error(`Rule ${id} not found`)

    return this.prisma.alertRule.update({
      where: { id },
      data: { isActive: !rule.isActive },
    })
  }

  /**
   * Evaluate all active rules against current market data.
   * Called by cron job every 5 minutes.
   */
  @Cron('*/5 * * * *')
  async evaluateAllRules(): Promise<void> {
    this.logger.log('Evaluating alert rules...')

    const rules = await this.prisma.alertRule.findMany({
      where: { isActive: true },
    })

    if (!rules.length) {
      this.logger.log('No active rules to evaluate')
      return
    }

    const evaluationPromises = rules.map((rule) =>
      this.evaluateRule(rule)
        .then((shouldTrigger) => ({ rule, shouldTrigger, error: null }))
        .catch((error) => ({ rule, shouldTrigger: false, error })),
    )

    const results = await Promise.all(evaluationPromises)

    let triggered = 0
    for (const result of results) {
      if (result.error) {
        this.logger.error(
          `Error evaluating rule ${result.rule.id} (${result.rule.name}): ${result.error instanceof Error ? result.error.message : result.error}`,
        )
      } else if (result.shouldTrigger) {
        triggered++
      }
    }

    this.logger.log(`Rule evaluation complete: ${triggered} alert(s) triggered from ${rules.length} rule(s)`)
  }

  /**
   * Evaluate a single rule and create an alert if triggered.
   */
  async evaluateRule(rule: {
    id: string
    name: string
    ticker: string | null
    ruleType: string
    threshold: number
    ticker2: string | null
    cooldownMin: number
    lastTriggered: Date | null
  }): Promise<boolean> {
    // Check cooldown
    if (rule.lastTriggered) {
      const cooldownMs = rule.cooldownMin * 60 * 1000
      const timeSinceTrigger = Date.now() - rule.lastTriggered.getTime()
      if (timeSinceTrigger < cooldownMs) {
        return false
      }
    }

    let triggered = false
    let alertTitle = ''
    let alertMessage = ''
    let alertTicker: string | null = null
    let priority = 'medium'

    switch (rule.ruleType) {
      case 'signal_score_above':
        triggered = await this.checkSignalScoreAbove(rule)
        if (triggered) {
          alertTitle = `Signal Score Alert: ${rule.name}`
          alertMessage = `Signal score exceeded ${rule.threshold} for ${rule.ticker ?? 'all tickers'}`
          alertTicker = rule.ticker
          priority = rule.threshold >= 80 ? 'high' : 'medium'
        }
        break

      case 'price_above':
        triggered = await this.checkPriceAbove(rule)
        if (triggered) {
          alertTitle = `Price Above Alert: ${rule.name}`
          alertMessage = `${rule.ticker} price crossed above $${rule.threshold}`
          alertTicker = rule.ticker
          priority = 'medium'
        }
        break

      case 'price_below':
        triggered = await this.checkPriceBelow(rule)
        if (triggered) {
          alertTitle = `Price Below Alert: ${rule.name}`
          alertMessage = `${rule.ticker} price crossed below $${rule.threshold}`
          alertTicker = rule.ticker
          priority = rule.threshold > 0 ? 'high' : 'medium'
        }
        break

      case 'rsi_below':
        triggered = await this.checkRsiBelow(rule)
        if (triggered) {
          alertTitle = `RSI Oversold Alert: ${rule.name}`
          alertMessage = `${rule.ticker} RSI dropped below ${rule.threshold} (oversold)`
          alertTicker = rule.ticker
          priority = 'medium'
        }
        break

      case 'rsi_above':
        triggered = await this.checkRsiAbove(rule)
        if (triggered) {
          alertTitle = `RSI Overbought Alert: ${rule.name}`
          alertMessage = `${rule.ticker} RSI rose above ${rule.threshold} (overbought)`
          alertTicker = rule.ticker
          priority = 'medium'
        }
        break

      case 'volume_spike':
        triggered = await this.checkVolumeSpike(rule)
        if (triggered) {
          alertTitle = `Volume Spike Alert: ${rule.name}`
          alertMessage = `${rule.ticker} volume spiked ${rule.threshold}× above average`
          alertTicker = rule.ticker
          priority = rule.threshold >= 3 ? 'high' : 'medium'
        }
        break

      case 'multi_factor_above':
        triggered = await this.checkMultiFactorAbove(rule)
        if (triggered) {
          alertTitle = `Multi-Factor Alert: ${rule.name}`
          alertMessage = `${rule.ticker ?? 'All tickers'} multi-factor score exceeded ${rule.threshold}`
          alertTicker = rule.ticker
          priority = rule.threshold >= 75 ? 'high' : 'medium'
        }
        break

      case 'correlation_break':
        triggered = await this.checkCorrelationBreak(rule)
        if (triggered) {
          alertTitle = `Correlation Break Alert: ${rule.name}`
          alertMessage = `Correlation between ${rule.ticker} and ${rule.ticker2} broke threshold ${rule.threshold}`
          alertTicker = rule.ticker
          priority = 'high'
        }
        break

      default:
        this.logger.warn(`Unknown rule type: ${rule.ruleType}`)
        return false
    }

    if (triggered) {
      await this.createAlert(rule, alertTitle, alertMessage, alertTicker, priority)
    }

    return triggered
  }

  /**
   * Check if any signal score exceeds the threshold.
   */
  private async checkSignalScoreAbove(rule: {
    ticker: string | null
    threshold: number
  }): Promise<boolean> {
    const since = new Date(Date.now() - 5 * 60 * 1000) // last 5 minutes
    const where: Record<string, unknown> = {
      generatedAt: { gte: since },
      score: { gte: rule.threshold },
    }
    if (rule.ticker) where.ticker = rule.ticker

    const count = await this.prisma.signal.count({ where })
    return count > 0
  }

  /**
   * Check if current price is above threshold.
   */
  private async checkPriceAbove(rule: {
    ticker: string | null
    threshold: number
  }): Promise<boolean> {
    if (!rule.ticker) return false

    const quote = await this.prisma.stockQuote.findFirst({
      where: { ticker: rule.ticker },
      orderBy: { fetchedAt: 'desc' },
    })

    if (!quote) return false
    return Number(quote.price) > rule.threshold
  }

  /**
   * Check if current price is below threshold.
   */
  private async checkPriceBelow(rule: {
    ticker: string | null
    threshold: number
  }): Promise<boolean> {
    if (!rule.ticker) return false

    const quote = await this.prisma.stockQuote.findFirst({
      where: { ticker: rule.ticker },
      orderBy: { fetchedAt: 'desc' },
    })

    if (!quote) return false
    return Number(quote.price) < rule.threshold
  }

  /**
   * Check if RSI is below threshold (oversold condition).
   */
  private async checkRsiBelow(rule: {
    ticker: string | null
    threshold: number
  }): Promise<boolean> {
    if (!rule.ticker) return false

    const technical = await this.prisma.technicalAnalysis.findFirst({
      where: { ticker: rule.ticker },
      orderBy: { date: 'desc' },
    })

    if (!technical || technical.rsi14 == null) return false
    return Number(technical.rsi14) < rule.threshold
  }

  /**
   * Check if RSI is above threshold (overbought condition).
   */
  private async checkRsiAbove(rule: {
    ticker: string | null
    threshold: number
  }): Promise<boolean> {
    if (!rule.ticker) return false

    const technical = await this.prisma.technicalAnalysis.findFirst({
      where: { ticker: rule.ticker },
      orderBy: { date: 'desc' },
    })

    if (!technical || technical.rsi14 == null) return false
    return Number(technical.rsi14) > rule.threshold
  }

  /**
   * Check if volume exceeds N× the average volume.
   * Uses the most recent quote volume vs the 20-day average from price history.
   */
  private async checkVolumeSpike(rule: {
    ticker: string | null
    threshold: number
  }): Promise<boolean> {
    if (!rule.ticker) return false

    const [quote, recentHistory] = await Promise.all([
      this.prisma.stockQuote.findFirst({
        where: { ticker: rule.ticker },
        orderBy: { fetchedAt: 'desc' },
      }),
      this.prisma.priceHistory.findMany({
        where: { ticker: rule.ticker },
        orderBy: { date: 'desc' },
        take: 20,
      }),
    ])

    if (!quote || !quote.volume || !Number(quote.volume)) return false
    if (recentHistory.length < 5) return false

    const currentVolume = Number(quote.volume)
    const avgVolume =
      recentHistory.reduce((sum, h) => sum + Number(h.volume), 0) / recentHistory.length

    if (avgVolume <= 0) return false

    const ratio = currentVolume / avgVolume
    return ratio > rule.threshold
  }

  /**
   * Check if multi-factor score exceeds threshold.
   */
  private async checkMultiFactorAbove(rule: {
    ticker: string | null
    threshold: number
  }): Promise<boolean> {
    const where: Record<string, unknown> = {}
    if (rule.ticker) where.ticker = rule.ticker

    const latest = await this.prisma.multiFactorScore.findFirst({
      where,
      orderBy: { computedAt: 'desc' },
    })

    if (!latest) return false
    return Number(latest.finalScore) > rule.threshold
  }

  /**
   * Check if correlation between two tickers has broken below threshold.
   * Uses 60-day rolling correlation from price history.
   */
  private async checkCorrelationBreak(rule: {
    ticker: string | null
    ticker2: string | null
    threshold: number
  }): Promise<boolean> {
    if (!rule.ticker || !rule.ticker2) return false

    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)

    const [history1, history2] = await Promise.all([
      this.prisma.priceHistory.findMany({
        where: { ticker: rule.ticker, date: { gte: since } },
        orderBy: { date: 'asc' },
      }),
      this.prisma.priceHistory.findMany({
        where: { ticker: rule.ticker2, date: { gte: since } },
        orderBy: { date: 'asc' },
      }),
    ])

    if (history1.length < 10 || history2.length < 10) return false

    // Build date-indexed price maps
    const prices1 = new Map<string, number>()
    const prices2 = new Map<string, number>()

    for (const h of history1) {
      const key = h.date.toISOString().split('T')[0]
      prices1.set(key, Number(h.close))
    }
    for (const h of history2) {
      const key = h.date.toISOString().split('T')[0]
      prices2.set(key, Number(h.close))
    }

    // Find common dates
    const commonDates = [...prices1.keys()].filter((d) => prices2.has(d)).sort()
    if (commonDates.length < 10) return false

    // Compute returns
    const returns1: number[] = []
    const returns2: number[] = []

    for (let i = 1; i < commonDates.length; i++) {
      const p1Prev = prices1.get(commonDates[i - 1])!
      const p1Curr = prices1.get(commonDates[i])!
      const p2Prev = prices2.get(commonDates[i - 1])!
      const p2Curr = prices2.get(commonDates[i])!

      returns1.push((p1Curr - p1Prev) / p1Prev)
      returns2.push((p2Curr - p2Prev) / p2Prev)
    }

    const correlation = pearsonCorrelation(returns1, returns2)

    // Alert when absolute correlation drops below threshold
    return Math.abs(correlation) < rule.threshold
  }

  /**
   * Create an alert record when a rule triggers.
   */
  private async createAlert(
    rule: { id: string; name: string },
    title: string,
    message: string,
    ticker: string | null,
    priority: string,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.alertRule.update({
        where: { id: rule.id },
        data: { lastTriggered: new Date() },
      }),
      this.prisma.alert.create({
        data: {
          ticker,
          type: `rule:${rule.name}`,
          title,
          message,
          priority,
        },
      }),
    ])

    this.logger.log(`Alert triggered: ${title}`)
  }

  /**
   * Manually trigger rule evaluation (for testing or on-demand).
   */
  async manualEvaluate(): Promise<{ evaluated: number; triggered: number }> {
    const rules = await this.prisma.alertRule.findMany({
      where: { isActive: true },
    })

    const evaluationPromises = rules.map((rule) =>
      this.evaluateRule(rule)
        .then((shouldTrigger) => ({ rule, shouldTrigger, error: null }))
        .catch((error) => ({ rule, shouldTrigger: false, error })),
    )

    const results = await Promise.all(evaluationPromises)

    let triggered = 0
    for (const result of results) {
      if (result.error) {
        this.logger.error(`Error evaluating rule ${result.rule.id}: ${result.error instanceof Error ? result.error.message : result.error}`)
      } else if (result.shouldTrigger) {
        triggered++
      }
    }

    return { evaluated: rules.length, triggered }
  }
}

/**
 * Pearson correlation coefficient between two return series.
 *
 * Formula: r = Σ((xi - x̄)(yi - ȳ)) / √(Σ(xi - x̄)² × Σ(yi - ȳ)²)
 *
 * Returns a value between -1 and 1.
 */
function pearsonCorrelation(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length)
  if (n < 2) return 0

  let sumX = 0,
    sumY = 0
  for (let i = 0; i < n; i++) {
    sumX += x[i]
    sumY += y[i]
  }
  const meanX = sumX / n
  const meanY = sumY / n

  let num = 0,
    denX = 0,
    denY = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX
    const dy = y[i] - meanY
    num += dx * dy
    denX += dx * dx
    denY += dy * dy
  }

  const den = Math.sqrt(denX * denY)
  return den === 0 ? 0 : num / den
}
