import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

// ── Types ──

type Strategy = 'signal_follow' | 'ma_cross' | 'rsi_reversion'

interface BacktestParams {
  ticker: string
  startDate: Date
  endDate: Date
  strategy: Strategy
  initialCapital: number
  slippage?: number // e.g., 0.001 for 0.1%
  spread?: number // e.g., 0.0005 for 0.05%
  commission?: number // e.g. 1.00 per trade
}

interface Trade {
  entryDate: Date
  exitDate: Date | null
  entryPrice: number
  exitPrice: number | null
  shares: number
  pnl: number
  pnlPct: number
  holdDays: number
  status: 'open' | 'closed'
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
  winRate: number
  profitFactor: number
  totalTrades: number
  winningTrades: number
  losingTrades: number
  avgHoldDays: number
  trades: Trade[]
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
    const { ticker, startDate, endDate, strategy, initialCapital, slippage = 0.0, spread = 0.0, commission = 0.0 } = params

    if (initialCapital <= 0) {
      throw new Error('initialCapital must be positive')
    }

    const prices = await this.fetchPriceHistory(ticker, startDate, endDate)

    if (prices.length < 2) {
      throw new Error(`Insufficient price data for ${ticker} in the given range`)
    }

    let trades: Trade[]

    switch (strategy) {
      case 'signal_follow':
        trades = await this.runSignalFollow(ticker, startDate, endDate, initialCapital, prices, slippage, spread, commission)
        break
      case 'ma_cross':
        trades = this.runMaCross(prices, initialCapital, slippage, spread, commission)
        break
      case 'rsi_reversion':
        trades = await this.runRsiReversion(ticker, startDate, endDate, prices, initialCapital, slippage, spread, commission)
        break
      default:
        throw new Error(`Unknown strategy: ${strategy}`)
    }

    const metrics = this.computeMetrics(trades, initialCapital, startDate, endDate, strategy, ticker)

    // Persist result
    await this.saveBacktestRun({
      ...metrics,
      strategy,
      ticker,
      startDate,
      endDate,
      initialCapital,
      trades,
    })

    return metrics
  }

  // ── Strategy: Signal Follow ──

  private async runSignalFollow(
    ticker: string,
    startDate: Date,
    endDate: Date,
    initialCapital: number,
    prices: PricePoint[],
    slippage: number,
    spread: number,
    commission: number,
  ): Promise<Trade[]> {
    const signals = await this.prisma.signal.findMany({
      where: {
        ticker,
        generatedAt: { gte: startDate, lte: endDate },
      },
      orderBy: { generatedAt: 'asc' },
    })

    if (!signals.length) {
      this.logger.warn(`No signals found for ${ticker} in range`)
      return []
    }

    const priceMap = this.buildPriceMap(prices)
    const trades: Trade[] = []
    let capital = initialCapital
    let position: { shares: number; entryPrice: number; entryDate: Date } | null = null

    for (const signal of signals) {
      const signalDate = signal.generatedAt
      const price = this.findPriceOnDate(priceMap, signalDate)
      if (!price) continue

      const label = signal.label.toUpperCase()

      if ((label === 'STRONG_BUY' || label === 'BUY') && !position) {
        const shares = Number((capital / price).toFixed(4))
        if (shares > 0) {
          position = { shares, entryPrice: price, entryDate: signalDate }
          capital -= shares * price
        }
      } else if ((label === 'STRONG_SELL' || label === 'SELL') && position) {
        const holdDays = this.daysBetween(position.entryDate, signalDate)
        const entryPriceWithCosts = position.entryPrice * (1 + slippage + spread / 2);
        const exitPriceWithCosts = price * (1 - slippage - spread / 2);
        const pnl = (exitPriceWithCosts - entryPriceWithCosts) * position.shares - (commission * 2);
        const pnlPct = position.entryPrice > 0 ? pnl / (position.entryPrice * position.shares) : 0

        trades.push({
          entryDate: position.entryDate,
          exitDate: signalDate,
          entryPrice: position.entryPrice,
          exitPrice: price,
          shares: position.shares,
          pnl,
          pnlPct,
          holdDays,
          status: 'closed',
        })

        capital += position.shares * price
        position = null
      }
    }

    // Close any open position at last available price
    if (position) {
      const lastPrice = prices[prices.length - 1].close
      const holdDays = this.daysBetween(position.entryDate, prices[prices.length - 1].date)
      const entryPriceWithCosts = position.entryPrice * (1 + slippage + spread / 2);
      const exitPriceWithCosts = lastPrice * (1 - slippage - spread / 2);
      const pnl = (exitPriceWithCosts - entryPriceWithCosts) * position.shares - (commission * 2);
      const pnlPct = position.entryPrice > 0 ? pnl / (position.entryPrice * position.shares) : 0

      trades.push({
        entryDate: position.entryDate,
        exitDate: prices[prices.length - 1].date,
        entryPrice: position.entryPrice,
        exitPrice: lastPrice,
        shares: position.shares,
        pnl,
        pnlPct,
        holdDays,
        status: 'closed',
      })
    }

    return trades
  }

  // ── Strategy: MA Crossover ──

  private runMaCross(prices: PricePoint[], initialCapital: number, slippage: number, spread: number, commission: number): Trade[] {
    const closes = prices.map(p => p.close)
    const dates = prices.map(p => p.date)

    if (closes.length < 50) {
      this.logger.warn('Insufficient data for MA cross (need 50+ days)')
      return []
    }

    const sma20: (number | null)[] = []
    const sma50: (number | null)[] = []

    for (let i = 0; i < closes.length; i++) {
      sma20.push(i >= 19 ? this.sma(closes, i, 20) : null)
      sma50.push(i >= 49 ? this.sma(closes, i, 50) : null)
    }

    const trades: Trade[] = []
    let position: { shares: number; entryPrice: number; entryDate: Date; entryIndex: number } | null = null
    let capital = initialCapital

    for (let i = 50; i < closes.length; i++) {
      const prevSma20 = sma20[i - 1]
      const prevSma50 = sma50[i - 1]
      const currSma20 = sma20[i]
      const currSma50 = sma50[i]

      if (prevSma20 == null || prevSma50 == null || currSma20 == null || currSma50 == null) continue

      const crossAbove = prevSma20 <= prevSma50 && currSma20 > currSma50
      const crossBelow = prevSma20 >= prevSma50 && currSma20 < currSma50

      if (crossAbove && !position) {
        const price = closes[i]
        const shares = Number((capital / price).toFixed(4))
        if (shares > 0) {
          position = { shares, entryPrice: price, entryDate: dates[i], entryIndex: i }
          capital -= shares * price
        }
      } else if (crossBelow && position) {
        const price = closes[i]
        const holdDays = this.daysBetween(position.entryDate, dates[i])
        const entryPriceWithCosts = position.entryPrice * (1 + slippage + spread / 2);
        const exitPriceWithCosts = price * (1 - slippage - spread / 2);
        const pnl = (exitPriceWithCosts - entryPriceWithCosts) * position.shares - (commission * 2);
        const pnlPct = position.entryPrice > 0 ? pnl / (position.entryPrice * position.shares) : 0

        trades.push({
          entryDate: position.entryDate,
          exitDate: dates[i],
          entryPrice: position.entryPrice,
          exitPrice: price,
          shares: position.shares,
          pnl,
          pnlPct,
          holdDays,
          status: 'closed',
        })

        capital += position.shares * price
        position = null
      }
    }

    // Close open position at end
    if (position) {
      const lastPrice = closes[closes.length - 1]
      const holdDays = this.daysBetween(position.entryDate, dates[dates.length - 1])
      const entryPriceWithCosts = position.entryPrice * (1 + slippage + spread / 2);
      const exitPriceWithCosts = lastPrice * (1 - slippage - spread / 2);
      const pnl = (exitPriceWithCosts - entryPriceWithCosts) * position.shares - (commission * 2);
      const pnlPct = position.entryPrice > 0 ? (lastPrice - position.entryPrice) / position.entryPrice : 0

      trades.push({
        entryDate: position.entryDate,
        exitDate: dates[dates.length - 1],
        entryPrice: position.entryPrice,
        exitPrice: lastPrice,
        shares: position.shares,
        pnl,
        pnlPct,
        holdDays,
        status: 'closed',
      })
    }

    return trades
  }

  // ── Strategy: RSI Reversion ──

  private async runRsiReversion(
    ticker: string,
    startDate: Date,
    endDate: Date,
    prices: PricePoint[],
    initialCapital: number,
    slippage: number,
    spread: number,
    commission: number,
  ): Promise<Trade[]> {
    // Try to get RSI from TechnicalAnalysis first
    const techData = await this.prisma.technicalAnalysis.findMany({
      where: {
        ticker,
        date: { gte: startDate, lte: endDate },
      },
      orderBy: { date: 'asc' },
    })

    let rsiValues: { date: Date; rsi: number }[] = []

    if (techData.length > 0) {
      rsiValues = techData
        .filter(t => t.rsi14 != null)
        .map(t => ({ date: t.date, rsi: Number(t.rsi14) }))
    } else {
      // Compute RSI from price history
      rsiValues = this.computeRsi(prices)
    }

    if (rsiValues.length < 2) {
      this.logger.warn(`Insufficient RSI data for ${ticker}`)
      return []
    }

    const priceMap = this.buildPriceMap(prices)
    const trades: Trade[] = []
    let position: { shares: number; entryPrice: number; entryDate: Date } | null = null
    let capital = initialCapital

    for (let i = 1; i < rsiValues.length; i++) {
      const curr = rsiValues[i]
      const prev = rsiValues[i - 1]
      const price = this.findPriceOnDate(priceMap, curr.date)
      if (!price) continue

      // Buy when RSI crosses above 30 (was oversold)
      if (prev.rsi <= 30 && curr.rsi > 30 && !position) {
        const shares = Number((capital / price).toFixed(4))
        if (shares > 0) {
          position = { shares, entryPrice: price, entryDate: curr.date }
          capital -= shares * price
        }
      }
      // Sell when RSI crosses above 70 (overbought)
      else if (prev.rsi <= 70 && curr.rsi > 70 && position) {
        const holdDays = this.daysBetween(position.entryDate, curr.date)
        const entryPriceWithCosts = position.entryPrice * (1 + slippage + spread / 2);
        const exitPriceWithCosts = price * (1 - slippage - spread / 2);
        const pnl = (exitPriceWithCosts - entryPriceWithCosts) * position.shares - (commission * 2);
        const pnlPct = position.entryPrice > 0 ? pnl / (position.entryPrice * position.shares) : 0

        trades.push({
          entryDate: position.entryDate,
          exitDate: curr.date,
          entryPrice: position.entryPrice,
          exitPrice: price,
          shares: position.shares,
          pnl,
          pnlPct,
          holdDays,
          status: 'closed',
        })

        capital += position.shares * price
        position = null
      }
    }

    // Close open position
    if (position) {
      const lastRsi = rsiValues[rsiValues.length - 1]
      const lastPrice = this.findPriceOnDate(priceMap, lastRsi.date) ?? prices[prices.length - 1].close
      const holdDays = this.daysBetween(position.entryDate, lastRsi.date)
      const entryPriceWithCosts = position.entryPrice * (1 + slippage + spread / 2);
      const exitPriceWithCosts = lastPrice * (1 - slippage - spread / 2);
      const pnl = (exitPriceWithCosts - entryPriceWithCosts) * position.shares - (commission * 2);
      const pnlPct = position.entryPrice > 0 ? pnl / (position.entryPrice * position.shares) : 0

      trades.push({
        entryDate: position.entryDate,
        exitDate: lastRsi.date,
        entryPrice: position.entryPrice,
        exitPrice: lastPrice,
        shares: position.shares,
        pnl,
        pnlPct,
        holdDays,
        status: 'closed',
      })
    }

    return trades
  }

  // ─────────────────────────────────────────────
  // Metrics computation
  // ─────────────────────────────────────────────

  private computeMetrics(
    trades: Trade[],
    initialCapital: number,
    startDate: Date,
    endDate: Date,
    strategy: string,
    ticker: string,
  ): BacktestResult {
    const closedTrades = trades.filter(t => t.status === 'closed')
    const winningTrades = closedTrades.filter(t => t.pnl > 0)
    const losingTrades = closedTrades.filter(t => t.pnl <= 0)

    const totalPnl = closedTrades.reduce((sum, t) => sum + t.pnl, 0)
    const finalCapital = initialCapital + totalPnl
    const totalReturn = initialCapital > 0 ? (totalPnl / initialCapital) * 100 : 0

    // CAGR
    const years = this.daysBetween(startDate, endDate) / 365.25
    const cagr = years > 0 && initialCapital > 0
      ? ((Math.pow(finalCapital / initialCapital, 1 / years) - 1) * 100)
      : 0

    // Sharpe ratio (from daily returns of the equity curve)
    const sharpeRatio = this.computeSharpeRatio(closedTrades, initialCapital)

    // Max drawdown
    const maxDrawdown = this.computeMaxDrawdown(closedTrades, initialCapital)

    // Win rate
    const winRate = closedTrades.length > 0
      ? (winningTrades.length / closedTrades.length) * 100
      : 0

    // Profit factor
    const grossProfit = winningTrades.reduce((sum, t) => sum + t.pnl, 0)
    const grossLoss = Math.abs(losingTrades.reduce((sum, t) => sum + t.pnl, 0))
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0

    // Average holding period
    const avgHoldDays = closedTrades.length > 0
      ? closedTrades.reduce((sum, t) => sum + t.holdDays, 0) / closedTrades.length
      : 0

    return {
      strategy,
      ticker,
      startDate,
      endDate,
      initialCapital,
      finalCapital: Number(finalCapital.toFixed(2)),
      totalReturn: Number(totalReturn.toFixed(2)),
      cagr: Number(cagr.toFixed(2)),
      sharpeRatio: Number(sharpeRatio.toFixed(3)),
      maxDrawdown: Number(maxDrawdown.toFixed(2)),
      winRate: Number(winRate.toFixed(2)),
      profitFactor: profitFactor === Infinity ? 999 : Number(profitFactor.toFixed(3)),
      totalTrades: closedTrades.length,
      winningTrades: winningTrades.length,
      losingTrades: losingTrades.length,
      avgHoldDays: Number(avgHoldDays.toFixed(1)),
      trades: closedTrades,
    }
  }

  private computeSharpeRatio(trades: Trade[], initialCapital: number): number {
    if (trades.length < 2) return 0

    // Build daily equity curve from trades
    const dailyReturns: number[] = []
    let equity = initialCapital

    for (const trade of trades) {
      if (trade.exitPrice == null) continue
      const tradeReturn = (trade.exitPrice - trade.entryPrice) / trade.entryPrice
      // Approximate daily return spread over holding period
      const dailyReturn = trade.holdDays > 0 ? tradeReturn / trade.holdDays : tradeReturn
      dailyReturns.push(dailyReturn)
    }

    if (dailyReturns.length < 2) return 0

    const mean = dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length
    const variance = dailyReturns.reduce((a, b) => a + (b - mean) ** 2, 0) / dailyReturns.length
    const stdDev = Math.sqrt(variance)

    const riskFreeDaily = 0.045 / 252
    const sharpe = stdDev > 0
      ? (mean - riskFreeDaily) / stdDev * Math.sqrt(252)
      : 0

    return sharpe
  }

  private computeMaxDrawdown(trades: Trade[], initialCapital: number): number {
    if (trades.length === 0) return 0

    let peak = initialCapital
    let maxDD = 0
    let equity = initialCapital

    for (const trade of trades) {
      equity += trade.pnl
      if (equity > peak) peak = equity
      const dd = (peak - equity) / peak
      if (dd > maxDD) maxDD = dd
    }

    return maxDD * 100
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

  private async fetchPriceHistory(ticker: string, start: Date, end: Date): Promise<PricePoint[]> {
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

    return records.map(r => ({
      date: r.date,
      close: Number(r.close),
    }))
  }

  private buildPriceMap(prices: PricePoint[]): Map<string, number> {
    const map = new Map<string, number>()
    for (const p of prices) {
      const key = p.date.toISOString().split('T')[0]
      map.set(key, p.close)
    }
    return map
  }

  private findPriceOnDate(priceMap: Map<string, number>, date: Date): number | null {
    const key = date.toISOString().split('T')[0]
    return priceMap.get(key) ?? null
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

  private daysBetween(a: Date, b: Date): number {
    return Math.round(Math.abs(b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000))
  }

  private sma(values: number[], endIndex: number, period: number): number {
    let sum = 0
    for (let i = endIndex - period + 1; i <= endIndex; i++) {
      sum += values[i]
    }
    return sum / period
  }

  private computeRsi(prices: PricePoint[], period: number = 14): { date: Date; rsi: number }[] {
    const closes = prices.map(p => p.close)
    const dates = prices.map(p => p.date)
    const results: { date: Date; rsi: number }[] = []

    if (closes.length < period + 1) return results

    // Compute changes
    const changes: number[] = []
    for (let i = 1; i < closes.length; i++) {
      changes.push(closes[i] - closes[i - 1])
    }

    // Initial average gain/loss
    let avgGain = 0
    let avgLoss = 0
    for (let i = 0; i < period; i++) {
      if (changes[i] > 0) avgGain += changes[i]
      else avgLoss += Math.abs(changes[i])
    }
    avgGain /= period
    avgLoss /= period

    // First RSI
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss
    results.push({ date: dates[period], rsi: 100 - 100 / (1 + rs) })

    // Wilder smoothing
    for (let i = period; i < changes.length; i++) {
      const change = changes[i]
      avgGain = (avgGain * (period - 1) + (change > 0 ? change : 0)) / period
      avgLoss = (avgLoss * (period - 1) + (change < 0 ? Math.abs(change) : 0)) / period

      const rs2 = avgLoss === 0 ? 100 : avgGain / avgLoss
      results.push({ date: dates[i + 1], rsi: 100 - 100 / (1 + rs2) })
    }

    return results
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
