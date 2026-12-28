/**
 * Pure, dependency-free backtest engine.
 *
 * Conventions (chosen to avoid flattering results):
 * - A strategy decides at the close of bar i; the order fills at the OPEN of
 *   bar i+1. Nothing trades on the same price that produced the signal.
 * - Every fill pays slippage + half the spread; commission is charged per fill.
 * - Equity is marked to market at every close, so drawdown and Sharpe include
 *   the losses you sit through while a position is still open.
 * - Optional stop loss is checked against each bar's low; a gap through the
 *   stop fills at the (worse) open.
 */

export interface Bar {
  date: Date
  open: number
  high: number
  low: number
  close: number
}

export type Action = 'BUY' | 'SELL' | null

export interface CostModel {
  /** Fractional slippage per fill, e.g. 0.0005 = 5 bps */
  slippage: number
  /** Fractional bid/ask spread; half is paid on each fill */
  spread: number
  /** Flat commission in dollars per fill */
  commission: number
}

export const DEFAULT_COSTS: CostModel = { slippage: 0.0005, spread: 0.0002, commission: 0 }

export interface SimOptions {
  initialCapital: number
  costs?: Partial<CostModel>
  /** Fraction of current equity to put into each new position (0..1]. Default 1. */
  allocation?: number
  /** Exit if price falls this fraction below the entry fill, e.g. 0.08. */
  stopLossPct?: number
  /** Buy at the open of the first bar (used for buy-and-hold). */
  enterAtStart?: boolean
}

export interface Trade {
  entryDate: Date
  exitDate: Date | null
  entryPrice: number
  exitPrice: number | null
  shares: number
  pnl: number
  pnlPct: number
  holdDays: number
  status: 'open' | 'closed'
  exitReason?: 'signal' | 'stop' | 'end'
}

export interface EquityPoint {
  date: string // YYYY-MM-DD
  equity: number
}

export interface SimResult {
  trades: Trade[]
  equity: EquityPoint[]
  /** Share of bars spent holding a position, 0..100 */
  exposurePct: number
}

export interface EquityMetrics {
  totalReturn: number // %
  cagr: number // %
  sharpeRatio: number
  maxDrawdown: number // %, positive number
  volatility: number // annualised %, from daily returns
}

const DAY_MS = 24 * 60 * 60 * 1000

export const dateKey = (d: Date) => d.toISOString().slice(0, 10)

const daysBetween = (a: Date, b: Date) => Math.round(Math.abs(b.getTime() - a.getTime()) / DAY_MS)

const openOf = (bar: Bar) => (bar.open > 0 ? bar.open : bar.close)

export function resolveCosts(costs?: Partial<CostModel>): CostModel {
  const pick = (v: number | undefined, d: number) => (v != null && Number.isFinite(v) && v >= 0 ? v : d)
  return {
    slippage: pick(costs?.slippage, DEFAULT_COSTS.slippage),
    spread: pick(costs?.spread, DEFAULT_COSTS.spread),
    commission: pick(costs?.commission, DEFAULT_COSTS.commission),
  }
}

export function simulate(bars: Bar[], actions: Action[], opts: SimOptions): SimResult {
  const costs = resolveCosts(opts.costs)
  const allocation = Math.min(Math.max(opts.allocation ?? 1, 0.01), 1)
  const stopLossPct = opts.stopLossPct && opts.stopLossPct > 0 ? opts.stopLossPct : null
  const buyMult = 1 + costs.slippage + costs.spread / 2
  const sellMult = 1 - costs.slippage - costs.spread / 2

  let cash = opts.initialCapital
  let pos: { shares: number; fill: number; date: Date; stop: number | null; index: number } | null = null
  let pending: Action = opts.enterAtStart ? 'BUY' : null
  let barsInMarket = 0
  const trades: Trade[] = []
  const equity: EquityPoint[] = []

  const close = (bar: Bar, rawPrice: number, reason: Trade['exitReason']) => {
    if (!pos) return
    const fill = rawPrice * sellMult
    cash += pos.shares * fill - costs.commission
    const pnl = (fill - pos.fill) * pos.shares - 2 * costs.commission
    trades.push({
      entryDate: pos.date,
      exitDate: bar.date,
      entryPrice: pos.fill,
      exitPrice: fill,
      shares: pos.shares,
      pnl,
      pnlPct: pos.fill > 0 ? pnl / (pos.fill * pos.shares) : 0,
      holdDays: daysBetween(pos.date, bar.date),
      status: 'closed',
      exitReason: reason,
    })
    pos = null
  }

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i]
    const open = openOf(bar)

    // 1. Fill yesterday's decision at today's open
    if (pending === 'BUY' && !pos) {
      const fill = open * buyMult
      const budget = cash * allocation - costs.commission
      const shares = budget > 0 ? budget / fill : 0
      if (shares > 0) {
        cash -= shares * fill + costs.commission
        pos = { shares, fill, date: bar.date, stop: stopLossPct ? fill * (1 - stopLossPct) : null, index: i }
      }
    } else if (pending === 'SELL' && pos) {
      close(bar, open, 'signal')
    }
    pending = null

    // 2. Stop loss during the bar
    if (pos && pos.stop != null && bar.low > 0 && bar.low <= pos.stop) {
      const gapped = pos.index !== i && open < pos.stop
      close(bar, gapped ? open : pos.stop, 'stop')
    }

    // 3. Mark to market at the close
    if (pos) barsInMarket++
    equity.push({ date: dateKey(bar.date), equity: cash + (pos ? pos.shares * bar.close : 0) })

    // 4. Today's decision fills tomorrow
    pending = actions[i] ?? null
  }

  // Liquidate anything still open at the final close
  if (pos && bars.length > 0) {
    const last = bars[bars.length - 1]
    close(last, last.close, 'end')
    equity[equity.length - 1] = { date: dateKey(last.date), equity: cash }
  }

  return {
    trades,
    equity,
    exposurePct: bars.length > 0 ? (barsInMarket / bars.length) * 100 : 0,
  }
}

export function equityMetrics(equity: EquityPoint[], startingEquity?: number): EquityMetrics {
  if (equity.length === 0) return { totalReturn: 0, cagr: 0, sharpeRatio: 0, maxDrawdown: 0, volatility: 0 }

  const start = startingEquity ?? equity[0].equity
  const end = equity[equity.length - 1].equity
  const totalReturn = start > 0 ? (end / start - 1) * 100 : 0

  const years = (Date.parse(equity[equity.length - 1].date) - Date.parse(equity[0].date)) / DAY_MS / 365.25
  const cagr = years > 0.01 && start > 0 && end > 0 ? (Math.pow(end / start, 1 / years) - 1) * 100 : totalReturn

  const values = [start, ...equity.map(p => p.equity)]
  const returns: number[] = []
  for (let i = 1; i < values.length; i++) {
    if (values[i - 1] > 0) returns.push(values[i] / values[i - 1] - 1)
  }
  let sharpeRatio = 0
  let volatility = 0
  if (returns.length > 1) {
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length
    const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / (returns.length - 1)
    const sd = Math.sqrt(variance)
    volatility = sd * Math.sqrt(252) * 100
    sharpeRatio = sd > 0 ? (mean / sd) * Math.sqrt(252) : 0
  }

  let peak = start
  let maxDD = 0
  for (const v of values) {
    if (v > peak) peak = v
    if (peak > 0) maxDD = Math.max(maxDD, (peak - v) / peak)
  }

  return { totalReturn, cagr, sharpeRatio, maxDrawdown: maxDD * 100, volatility }
}

export function tradeStats(trades: Trade[]) {
  const closed = trades.filter(t => t.status === 'closed')
  const wins = closed.filter(t => t.pnl > 0)
  const losses = closed.filter(t => t.pnl <= 0)
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0)
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0))
  return {
    totalTrades: closed.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    winRate: closed.length > 0 ? (wins.length / closed.length) * 100 : 0,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0,
    avgHoldDays: closed.length > 0 ? closed.reduce((s, t) => s + t.holdDays, 0) / closed.length : 0,
  }
}

/**
 * Split an equity curve at `1 - holdoutFraction` of its length and measure
 * each part separately. Use the first part to choose a strategy and treat the
 * second as the honest check: if it falls apart there, the edge was luck.
 */
export function splitPeriods(equity: EquityPoint[], holdoutFraction = 0.3) {
  const frac = Math.min(Math.max(holdoutFraction, 0.1), 0.5)
  const cut = Math.floor(equity.length * (1 - frac))
  if (cut < 2 || equity.length - cut < 2) return null
  const inSample = equity.slice(0, cut)
  const outOfSample = equity.slice(cut - 1) // start from the last in-sample close
  return {
    splitDate: equity[cut].date,
    inSample: equityMetrics(inSample),
    outOfSample: equityMetrics(outOfSample.slice(1), outOfSample[0].equity),
  }
}

// ── Strategy signal generators ────────────────────────────────────────────────

const smaAt = (values: number[], end: number, period: number) => {
  let sum = 0
  for (let i = end - period + 1; i <= end; i++) sum += values[i]
  return sum / period
}

export function maCrossActions(bars: Bar[], fast = 20, slow = 50): Action[] {
  const closes = bars.map(b => b.close)
  const actions: Action[] = bars.map(() => null)
  for (let i = slow; i < closes.length; i++) {
    const pf = smaAt(closes, i - 1, fast), ps = smaAt(closes, i - 1, slow)
    const cf = smaAt(closes, i, fast), cs = smaAt(closes, i, slow)
    if (pf <= ps && cf > cs) actions[i] = 'BUY'
    else if (pf >= ps && cf < cs) actions[i] = 'SELL'
  }
  return actions
}

export function rsiSeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = closes.map(() => null)
  if (closes.length < period + 1) return out
  let gain = 0, loss = 0
  for (let i = 1; i <= period; i++) {
    const ch = closes[i] - closes[i - 1]
    if (ch > 0) gain += ch
    else loss -= ch
  }
  gain /= period
  loss /= period
  const rsi = () => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss))
  out[period] = rsi()
  for (let i = period + 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1]
    gain = (gain * (period - 1) + Math.max(ch, 0)) / period
    loss = (loss * (period - 1) + Math.max(-ch, 0)) / period
    out[i] = rsi()
  }
  return out
}

export function rsiReversionActions(bars: Bar[], buyBelow = 30, sellAbove = 70, period = 14): Action[] {
  const rsi = rsiSeries(bars.map(b => b.close), period)
  return bars.map((_, i) => {
    const prev = rsi[i - 1], curr = rsi[i]
    if (prev == null || curr == null) return null
    if (prev <= buyBelow && curr > buyBelow) return 'BUY'
    if (prev <= sellAbove && curr > sellAbove) return 'SELL'
    return null
  })
}

/**
 * News signals arrive at arbitrary times. A signal generated on day D can only
 * be acted on at the next session's open, so it is attached to the last bar on
 * or before D (which fills at the following open).
 */
export function signalFollowActions(bars: Bar[], signals: { generatedAt: Date; label: string }[]): Action[] {
  const actions: Action[] = bars.map(() => null)
  let j = 0
  for (const s of [...signals].sort((a, b) => a.generatedAt.getTime() - b.generatedAt.getTime())) {
    const key = dateKey(s.generatedAt)
    while (j + 1 < bars.length && dateKey(bars[j + 1].date) <= key) j++
    if (bars.length === 0 || dateKey(bars[j].date) > key) continue
    const label = s.label.toUpperCase()
    if (label === 'BUY' || label === 'STRONG_BUY') actions[j] = 'BUY'
    else if (label === 'SELL' || label === 'STRONG_SELL') actions[j] = 'SELL'
  }
  return actions
}

// ── Multi-asset portfolio (used by portfolio buckets) ────────────────────────

export type RebalanceFrequency = 'none' | 'monthly' | 'quarterly' | 'yearly'

/**
 * Buy-and-hold a weighted basket with optional calendar rebalancing. Only
 * dates where every ticker has a bar are used, so the start date is set by the
 * youngest ticker. Weights are normalised to sum to 1.
 */
export function simulatePortfolio(
  barsByTicker: Record<string, Bar[]>,
  weights: Record<string, number>,
  opts: { initialCapital: number; rebalance?: RebalanceFrequency; costs?: Partial<CostModel> },
): { equity: EquityPoint[]; startDate: string | null; tickers: string[] } {
  const tickers = Object.keys(weights).filter(t => weights[t] > 0 && (barsByTicker[t]?.length ?? 0) > 0)
  if (tickers.length === 0) return { equity: [], startDate: null, tickers }
  const totalW = tickers.reduce((s, t) => s + weights[t], 0)
  const w = Object.fromEntries(tickers.map(t => [t, weights[t] / totalW]))
  const costs = resolveCosts(opts.costs)
  const costRate = costs.slippage + costs.spread / 2

  const closeMaps = Object.fromEntries(tickers.map(t => [t, new Map(barsByTicker[t].map(b => [dateKey(b.date), b.close]))]))
  const dates = [...closeMaps[tickers[0]].keys()]
    .filter(d => tickers.every(t => (closeMaps[t].get(d) ?? 0) > 0))
    .sort()
  if (dates.length === 0) return { equity: [], startDate: null, tickers }

  const periodKey = (d: string) => {
    const [y, m] = d.split('-').map(Number)
    switch (opts.rebalance ?? 'none') {
      case 'monthly': return `${y}-${m}`
      case 'quarterly': return `${y}-${Math.ceil(m / 3)}`
      case 'yearly': return `${y}`
      default: return 'all'
    }
  }

  const price = (t: string, d: string) => closeMaps[t].get(d)!
  let shares: Record<string, number> = {}
  const buyAt = (d: string, value: number) => {
    const investable = value * (1 - costRate)
    shares = Object.fromEntries(tickers.map(t => [t, (investable * w[t]) / price(t, d)]))
  }

  buyAt(dates[0], opts.initialCapital)
  const equity: EquityPoint[] = []
  let lastPeriod = periodKey(dates[0])
  for (const d of dates) {
    let value = tickers.reduce((s, t) => s + shares[t] * price(t, d), 0)
    const p = periodKey(d)
    if (p !== lastPeriod) {
      // Rebalance: pay costs only on the amount that actually moves
      const turnover = tickers.reduce((s, t) => s + Math.abs(shares[t] * price(t, d) - value * w[t]), 0)
      value -= turnover * costRate
      shares = Object.fromEntries(tickers.map(t => [t, (value * w[t]) / price(t, d)]))
      lastPeriod = p
    }
    equity.push({ date: d, equity: value })
  }
  return { equity, startDate: dates[0], tickers }
}
