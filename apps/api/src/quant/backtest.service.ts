import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import {
  Bar, CostModel, EquityMetrics, EquityPoint, Trade,
  equityMetrics, maCrossActions, resolveCosts, rsiReversionActions, signalFollowActions,
  simulate, splitPeriods, tradeStats, dateKey,
} from './backtest-engine'

// ── Types ──

export type Strategy = 'signal_follow' | 'ma_cross' | 'rsi_reversion' | 'buy_and_hold'

export const STRATEGIES: Strategy[] = ['signal_follow', 'ma_cross', 'rsi_reversion', 'buy_and_hold']

export interface BacktestParams {
  ticker: string
  startDate: Date
  endDate: Date
  strategy: Strategy
  initialCapital: number
  slippage?: number // e.g., 0.0005 for 0.05%
  spread?: number // e.g., 0.0002 for 0.02%
  commission?: number // dollars per fill
  /** Fraction of equity per position, 0..1 (default 1) */
  allocation?: number
  /** Stop loss as a fraction below entry, e.g. 0.08 */
  stopLossPct?: number
  /** Share of the period held back as out-of-sample (default 0.3) */
  holdoutFraction?: number
  /** Benchmark ticker to compare against (default SPY) */
  benchmarkTicker?: string
}

export type { Trade }

export interface BenchmarkResult extends EquityMetrics {
  ticker: string
  label: string
  equityCurve: EquityPoint[]
}

export interface BacktestResult {
  strategy: string
  ticker: string
  startDate: Date
  endDate: Date
  initialCapital: number
  finalCapital: number
  totalReturn: number
  cagr: number
  sharpeRatio: number
  maxDrawdown: number
  volatility: number
  exposurePct: number
  winRate: number
  profitFactor: number
  totalTrades: number
  winningTrades: number
  losingTrades: number
  avgHoldDays: number
  trades: Trade[]
  equityCurve: EquityPoint[]
  benchmarks: BenchmarkResult[]
  periods: ReturnType<typeof splitPeriods>
  assumptions: CostModel & { allocation: number; stopLossPct: number | null; fills: string }
  warnings: string[]
}

export interface SignalAccuracySummary {
  totalSignals: number
  accuracy7d: number
  accuracy30d: number
  avgReturn7d: number
  avgReturn30d: number
  byLabel: Record<string, {
    count: number
    accuracy7d: number
    accuracy30d: number
    avgReturn7d: number
    avgReturn30d: number
  }>
}

@Injectable()
export class BacktestService {
  private readonly logger = new Logger(BacktestService.name)

  constructor(private prisma: PrismaService) {}

  // ─────────────────────────────────────────────
  // 1. runBacktest — Full strategy backtest
  // ─────────────────────────────────────────────

  async runBacktest(params: BacktestParams): Promise<BacktestResult> {
    const { ticker, startDate, endDate, strategy, initialCapital } = params

    if (!(initialCapital > 0)) {
      throw new Error('initialCapital must be positive')
    }
    if (!STRATEGIES.includes(strategy)) {
      throw new Error(`Unknown strategy: ${strategy}`)
    }

    const bars = await this.fetchBars(ticker, startDate, endDate)
    if (bars.length < 2) {
      throw new Error(`Insufficient price data for ${ticker} in the given range`)
    }

    const costs = resolveCosts({ slippage: params.slippage, spread: params.spread, commission: params.commission })
    const allocation = Math.min(Math.max(params.allocation ?? 1, 0.01), 1)
    const stopLossPct = params.stopLossPct && params.stopLossPct > 0 && params.stopLossPct < 1 ? params.stopLossPct : undefined
    const warnings: string[] = []

    const actions = await this.actionsFor(strategy, ticker, bars, startDate, endDate, warnings)
    const sim = simulate(bars, actions, {
      initialCapital, costs, allocation, stopLossPct, enterAtStart: strategy === 'buy_and_hold',
    })

    const benchmarks: BenchmarkResult[] = []
    if (strategy !== 'buy_and_hold') {
      benchmarks.push(this.buyAndHold(ticker, `Buy & hold ${ticker}`, bars, initialCapital, costs))
    }
    const benchTicker = (params.benchmarkTicker || 'SPY').toUpperCase()
    if (benchTicker !== ticker) {
      const benchBars = await this.fetchBars(benchTicker, startDate, endDate)
      if (benchBars.length >= 2) {
        benchmarks.push(this.buyAndHold(benchTicker, `Buy & hold ${benchTicker}`, benchBars, initialCapital, costs))
      } else {
        warnings.push(`No ${benchTicker} price history stored for this period, so there is no index comparison. Download ${benchTicker} history first.`)
      }
    }

    const metrics = this.computeMetrics(sim.trades, initialCapital, startDate, endDate, strategy, ticker, sim.equity)
    const years = (endDate.getTime() - startDate.getTime()) / (365.25 * 86_400_000)
    if (years < 5) warnings.push('Less than 5 years tested. Results this short say little about future performance.')
    if (metrics.totalTrades > 0 && metrics.totalTrades < 20) warnings.push(`Only ${metrics.totalTrades} trades. That is too few to tell skill from luck.`)

    const result: BacktestResult = {
      ...metrics,
      exposurePct: Number(sim.exposurePct.toFixed(1)),
      benchmarks,
      periods: this.roundPeriods(splitPeriods(sim.equity, params.holdoutFraction ?? 0.3)),
      assumptions: { ...costs, allocation, stopLossPct: stopLossPct ?? null, fills: 'next bar open' },
      warnings,
    }

    await this.saveBacktestRun({ ...result, strategy, ticker, startDate, endDate, initialCapital })
    return result
  }

  private async actionsFor(strategy: Strategy, ticker: string, bars: Bar[], startDate: Date, endDate: Date, warnings: string[]) {
    switch (strategy) {
      case 'ma_cross':
        if (bars.length < 51) warnings.push('MA cross needs more than 50 days of data before it can trade.')
        return maCrossActions(bars)
      case 'rsi_reversion':
        return rsiReversionActions(bars)
      case 'signal_follow': {
        const signals = await this.prisma.signal.findMany({
          where: { ticker, generatedAt: { gte: startDate, lte: endDate } },
          orderBy: { generatedAt: 'asc' },
          select: { generatedAt: true, label: true },
        })
        if (!signals.length) {
          this.logger.warn(`No signals found for ${ticker} in range`)
          warnings.push('No news signals stored for this ticker and period. Signals only exist from when AgenTrade was running.')
        }
        return signalFollowActions(bars, signals)
      }
      case 'buy_and_hold':
        return bars.map(() => null)
    }
  }

  private buyAndHold(ticker: string, label: string, bars: Bar[], initialCapital: number, costs: CostModel): BenchmarkResult {
    const sim = simulate(bars, bars.map(() => null), { initialCapital, costs, enterAtStart: true })
    const m = equityMetrics(sim.equity, initialCapital)
    return { ticker, label, ...this.roundMetrics(m), equityCurve: sim.equity }
  }

  private roundPeriods(p: ReturnType<typeof splitPeriods>) {
    return p && { splitDate: p.splitDate, inSample: this.roundMetrics(p.inSample), outOfSample: this.roundMetrics(p.outOfSample) }
  }

  private roundMetrics(m: EquityMetrics): EquityMetrics {
    return {
      totalReturn: Number(m.totalReturn.toFixed(2)),
      cagr: Number(m.cagr.toFixed(2)),
      sharpeRatio: Number(m.sharpeRatio.toFixed(3)),
      maxDrawdown: Number(m.maxDrawdown.toFixed(2)),
      volatility: Number(m.volatility.toFixed(2)),
    }
  }

  // ── Metrics ──

  private computeMetrics(
    trades: Trade[],
    initialCapital: number,
    startDate: Date,
    endDate: Date,
    strategy: string,
    ticker: string,
    equity?: EquityPoint[],
  ) {
    const closedTrades = trades.filter(t => t.status === 'closed')
    const stats = tradeStats(closedTrades)

    // Without a daily curve (legacy callers) fall back to a curve built from trade exits
    const curve: EquityPoint[] = equity && equity.length > 0 ? equity : this.curveFromTrades(closedTrades, initialCapital, startDate, endDate)
    const m = this.roundMetrics(equityMetrics(curve, initialCapital))
    const finalCapital = curve.length > 0 ? curve[curve.length - 1].equity : initialCapital

    return {
      strategy,
      ticker,
      startDate,
      endDate,
      initialCapital,
      finalCapital: Number(finalCapital.toFixed(2)),
      ...m,
      winRate: Number(stats.winRate.toFixed(2)),
      profitFactor: stats.profitFactor === Infinity ? 999 : Number(stats.profitFactor.toFixed(3)),
      totalTrades: stats.totalTrades,
      winningTrades: stats.winningTrades,
      losingTrades: stats.losingTrades,
      avgHoldDays: Number(stats.avgHoldDays.toFixed(1)),
      trades: closedTrades,
      equityCurve: curve,
    }
  }

  private curveFromTrades(trades: Trade[], initialCapital: number, startDate: Date, endDate: Date): EquityPoint[] {
    let equity = initialCapital
    const points: EquityPoint[] = [{ date: dateKey(startDate), equity }]
    for (const t of [...trades].sort((a, b) => (a.exitDate?.getTime() ?? 0) - (b.exitDate?.getTime() ?? 0))) {
      equity += t.pnl
      points.push({ date: dateKey(t.exitDate ?? endDate), equity })
    }
    if (points[points.length - 1].date !== dateKey(endDate)) points.push({ date: dateKey(endDate), equity })
    return points
  }

  // ─────────────────────────────────────────────
  // 2. evaluateSignalAccuracy — Signal P&L tracking
  // ─────────────────────────────────────────────

  async evaluateSignalAccuracy(): Promise<SignalAccuracySummary> {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

    // Find signals older than 7 days that haven't been evaluated
    const signals = await this.prisma.signal.findMany({
      where: {
        generatedAt: { lte: sevenDaysAgo },
      },
      orderBy: { generatedAt: 'asc' },
    })

    if (!signals.length) {
      this.logger.log('No signals to evaluate')
      return {
        totalSignals: 0,
        accuracy7d: 0,
        accuracy30d: 0,
        avgReturn7d: 0,
        avgReturn30d: 0,
        byLabel: {},
      }
    }

    // Fetch all price history we might need
    const tickers = [...new Set(signals.map(s => s.ticker))]
    const earliestSignal = new Date(Math.min(...signals.map(s => s.generatedAt.getTime())))
    const latestNeeded = new Date(Date.now())

    const allPrices = await this.prisma.priceHistory.findMany({
      where: {
        ticker: { in: tickers },
        interval: '1d',
        date: { gte: new Date(earliestSignal.getTime() - 35 * 24 * 60 * 60 * 1000), lte: latestNeeded },
      },
      orderBy: [{ ticker: 'asc' }, { date: 'asc' }],
    })

    const priceMapByTicker: Record<string, PricePoint[]> = {}
    for (const p of allPrices) {
      if (!priceMapByTicker[p.ticker]) priceMapByTicker[p.ticker] = []
      priceMapByTicker[p.ticker].push({ date: p.date, close: Number(p.close) })
    }

    let evaluated = 0
    const results: {
      label: string
      return7d: number | null
      return30d: number | null
      wasCorrect7d: boolean | null
      wasCorrect30d: boolean | null
    }[] = []

    for (const signal of signals) {
      const prices = priceMapByTicker[signal.ticker]
      if (!prices || prices.length === 0) continue

      const signalPrice = Number(signal.priceAtSignal)
      if (!signalPrice) continue

      const priceAt7d = this.findPriceAfterDays(prices, signal.generatedAt, 7)
      const priceAt30d = this.findPriceAfterDays(prices, signal.generatedAt, 30)

      const return7d = priceAt7d != null && signalPrice > 0
        ? ((priceAt7d - signalPrice) / signalPrice) * 100
        : null
      const return30d = priceAt30d != null && signalPrice > 0
        ? ((priceAt30d - signalPrice) / signalPrice) * 100
        : null

      const label = signal.label.toUpperCase()
      const isBullish = label === 'STRONG_BUY' || label === 'BUY'
      const isBearish = label === 'STRONG_SELL' || label === 'SELL'

      const wasCorrect7d = return7d != null
        ? (isBullish ? return7d > 0 : isBearish ? return7d < 0 : null)
        : null
      const wasCorrect30d = return30d != null
        ? (isBullish ? return30d > 0 : isBearish ? return30d < 0 : null)
        : null

      // Upsert SignalHistory
      try {
        await this.prisma.signalHistory.upsert({
          where: { signalId: signal.id },
          update: {
            priceAtSignal: signalPrice,
            price7d: priceAt7d,
            price30d: priceAt30d,
            return7d,
            return30d,
            wasCorrect7d,
            wasCorrect30d,
            evaluatedAt: new Date(),
          },
          create: {
            signalId: signal.id,
            priceAtSignal: signalPrice,
            price7d: priceAt7d,
            price30d: priceAt30d,
            return7d,
            return30d,
            wasCorrect7d,
            wasCorrect30d,
            evaluatedAt: new Date(),
          },
        })
        evaluated++
      } catch (err) {
        this.logger.error(`Failed to upsert SignalHistory for ${signal.id}: ${err}`)
      }

      results.push({
        label: signal.label,
        return7d,
        return30d,
        wasCorrect7d,
        wasCorrect30d,
      })
    }

    // Aggregate stats
    const valid7d = results.filter(r => r.wasCorrect7d != null)
    const valid30d = results.filter(r => r.wasCorrect30d != null)

    const accuracy7d = valid7d.length > 0
      ? (valid7d.filter(r => r.wasCorrect7d === true).length / valid7d.length) * 100
      : 0
    const accuracy30d = valid30d.length > 0
      ? (valid30d.filter(r => r.wasCorrect30d === true).length / valid30d.length) * 100
      : 0

    const returns7d = results.filter(r => r.return7d != null).map(r => r.return7d as number)
    const returns30d = results.filter(r => r.return30d != null).map(r => r.return30d as number)

    const avgReturn7d = returns7d.length > 0
      ? returns7d.reduce((a, b) => a + b, 0) / returns7d.length
      : 0
    const avgReturn30d = returns30d.length > 0
      ? returns30d.reduce((a, b) => a + b, 0) / returns30d.length
      : 0

    // By label breakdown
    const byLabel: Record<string, {
      count: number
      accuracy7d: number
      accuracy30d: number
      avgReturn7d: number
      avgReturn30d: number
    }> = {}

    const labelGroups: Record<string, typeof results> = {}
    for (const r of results) {
      if (!labelGroups[r.label]) labelGroups[r.label] = []
      labelGroups[r.label].push(r)
    }

    for (const [label, group] of Object.entries(labelGroups)) {
      const g7d = group.filter(r => r.wasCorrect7d != null)
      const g30d = group.filter(r => r.wasCorrect30d != null)
      const r7d = group.filter(r => r.return7d != null).map(r => r.return7d as number)
      const r30d = group.filter(r => r.return30d != null).map(r => r.return30d as number)

      byLabel[label] = {
        count: group.length,
        accuracy7d: g7d.length > 0
          ? Number(((g7d.filter(r => r.wasCorrect7d === true).length / g7d.length) * 100).toFixed(1))
          : 0,
        accuracy30d: g30d.length > 0
          ? Number(((g30d.filter(r => r.wasCorrect30d === true).length / g30d.length) * 100).toFixed(1))
          : 0,
        avgReturn7d: r7d.length > 0
          ? Number((r7d.reduce((a, b) => a + b, 0) / r7d.length).toFixed(2))
          : 0,
        avgReturn30d: r30d.length > 0
          ? Number((r30d.reduce((a, b) => a + b, 0) / r30d.length).toFixed(2))
          : 0,
      }
    }

    this.logger.log(`Evaluated ${evaluated} signals: 7d accuracy ${accuracy7d.toFixed(1)}%, 30d accuracy ${accuracy30d.toFixed(1)}%`)

    return {
      totalSignals: results.length,
      accuracy7d: Number(accuracy7d.toFixed(1)),
      accuracy30d: Number(accuracy30d.toFixed(1)),
      avgReturn7d: Number(avgReturn7d.toFixed(2)),
      avgReturn30d: Number(avgReturn30d.toFixed(2)),
      byLabel,
    }
  }

  // ─────────────────────────────────────────────
  // 3. getBacktestResults — Retrieve stored results
  // ─────────────────────────────────────────────

  async getBacktestResults(options?: {
    ticker?: string
    strategy?: string
    limit?: number
  }): Promise<StoredBacktestResult[]> {
    const { ticker, strategy, limit = 20 } = options || {}

    const where: Record<string, unknown> = {}
    if (ticker) where.ticker = ticker
    if (strategy) where.strategy = strategy

    const runs = await this.prisma.backtestRun.findMany({
      where,
      orderBy: { runAt: 'desc' },
      take: limit,
    })

    return runs.map(run => ({
      id: run.id,
      strategy: run.strategy,
      ticker: run.ticker,
      startDate: run.startDate,
      endDate: run.endDate,
      initialCapital: Number(run.initialCapital),
      finalCapital: Number(run.finalCapital),
      totalReturn: Number(run.totalReturn),
      cagr: Number(run.cagr),
      sharpeRatio: run.sharpeRatio != null ? Number(run.sharpeRatio) : null,
      maxDrawdown: Number(run.maxDrawdown),
      winRate: Number(run.winRate),
      profitFactor: run.profitFactor != null ? Number(run.profitFactor) : null,
      totalTrades: run.totalTrades,
      winningTrades: run.winningTrades,
      losingTrades: run.losingTrades,
      avgHoldDays: run.avgHoldDays != null ? Number(run.avgHoldDays) : null,
      runAt: run.runAt,
    }))
  }

  // ─────────────────────────────────────────────
  // Persistence
  // ─────────────────────────────────────────────

  private async saveBacktestRun(data: {
    strategy: string
    ticker: string
    startDate: Date
    endDate: Date
    initialCapital: number
    finalCapital: number
    totalReturn: number
    cagr: number
    sharpeRatio: number
    maxDrawdown: number
    winRate: number
    profitFactor: number
    totalTrades: number
    winningTrades: number
    losingTrades: number
    avgHoldDays: number
    trades: Trade[]
  }): Promise<void> {
    try {
      await this.prisma.backtestRun.create({
        data: {
          strategy: data.strategy,
          ticker: data.ticker,
          startDate: data.startDate,
          endDate: data.endDate,
          initialCapital: data.initialCapital,
          finalCapital: data.finalCapital,
          totalReturn: data.totalReturn,
          cagr: data.cagr,
          sharpeRatio: data.sharpeRatio,
          maxDrawdown: data.maxDrawdown,
          winRate: data.winRate,
          profitFactor: data.profitFactor,
          totalTrades: data.totalTrades,
          winningTrades: data.winningTrades,
          losingTrades: data.losingTrades,
          avgHoldDays: data.avgHoldDays,
          trades: JSON.stringify(data.trades),
        },
      })
      this.logger.log(`Saved backtest: ${data.strategy} on ${data.ticker} — ${data.totalTrades} trades, ${data.totalReturn}% return`)
    } catch (err) {
      this.logger.error(`Failed to save backtest run: ${err}`)
    }
  }

  // ─────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────

  /** Daily bars, oldest first, one per trading day. */
  private async fetchBars(ticker: string, start: Date, end: Date): Promise<Bar[]> {
    const records = await this.prisma.priceHistory.findMany({
      where: {
        ticker,
        interval: '1d',
        date: {
          gte: this.startOfUtcDay(start),
          lte: this.endOfUtcDay(end),
        },
      },
      orderBy: { date: 'asc' },
    })

    // Older downloads could store the same trading day twice; keep the last
    const byDay = new Map<string, Bar>()
    for (const r of records) {
      const close = Number(r.close)
      if (!(close > 0)) continue
      byDay.set(dateKey(r.date), {
        date: new Date(`${dateKey(r.date)}T00:00:00.000Z`),
        open: Number(r.open ?? close) || close,
        high: Number(r.high ?? close) || close,
        low: Number(r.low ?? close) || close,
        close,
      })
    }
    return [...byDay.values()].sort((a, b) => a.date.getTime() - b.date.getTime())
  }

  private findPriceAfterDays(
    prices: PricePoint[],
    fromDate: Date,
    days: number,
  ): number | null {
    const targetTime = fromDate.getTime() + days * 24 * 60 * 60 * 1000
    let closest: PricePoint | null = null
    let closestDist = Infinity

    for (const p of prices) {
      const dist = Math.abs(p.date.getTime() - targetTime)
      if (dist < closestDist) {
        closestDist = dist
        closest = p
      }
    }

    // Only return if within 3 days of target
    return closest && closestDist <= 3 * 24 * 60 * 60 * 1000 ? closest.close : null
  }

  private startOfUtcDay(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0))
  }

  private endOfUtcDay(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999))
  }

}

// ── Helper interfaces ──

interface PricePoint {
  date: Date
  close: number
}

export interface StoredBacktestResult {
  id: string
  strategy: string
  ticker: string
  startDate: Date
  endDate: Date
  initialCapital: number
  finalCapital: number
  totalReturn: number
  cagr: number
  sharpeRatio: number | null
  maxDrawdown: number
  winRate: number
  profitFactor: number | null
  totalTrades: number
  winningTrades: number
  losingTrades: number
  avgHoldDays: number | null
  runAt: Date
}
