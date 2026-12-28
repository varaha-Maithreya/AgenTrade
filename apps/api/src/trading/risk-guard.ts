/**
 * Risk rails for the paper trading loop. Pure functions over the account
 * state so they can be tested without a database or a broker.
 *
 * The order path is: decision rule → sizePosition → checkOrder → fill.
 * Nothing reaches a fill unless checkOrder allows it.
 */

export interface RiskLimits {
  /** Max share of equity in any single position, e.g. 0.10 */
  maxPositionPct: number
  /** Equity at risk per trade between entry and stop, e.g. 0.01 */
  riskPerTradePct: number
  /** Stop loss below the entry price, e.g. 0.08 */
  stopLossPct: number
  /** Halt new buys for the rest of the day after losing this much since the open, e.g. 0.02 */
  maxDailyLossPct: number
  /** Halt all trading (until reset) after this drawdown from the equity peak, e.g. 0.10 */
  maxDrawdownPct: number
  maxTradesPerDay: number
  maxOpenPositions: number
}

export const DEFAULT_LIMITS: RiskLimits = {
  maxPositionPct: 0.10,
  riskPerTradePct: 0.01,
  stopLossPct: 0.08,
  maxDailyLossPct: 0.02,
  maxDrawdownPct: 0.10,
  maxTradesPerDay: 4,
  maxOpenPositions: 5,
}

export function limitsFromEnv(get: (key: string) => string | undefined): RiskLimits {
  const num = (key: string, fallback: number, lo: number, hi: number) => {
    const raw = get(key)
    const v = raw == null || raw === '' ? NaN : Number(raw)
    return Number.isFinite(v) && v >= lo && v <= hi ? v : fallback
  }
  return {
    maxPositionPct: num('RISK_MAX_POSITION_PCT', DEFAULT_LIMITS.maxPositionPct, 0.01, 1),
    riskPerTradePct: num('RISK_PER_TRADE_PCT', DEFAULT_LIMITS.riskPerTradePct, 0.001, 0.05),
    stopLossPct: num('RISK_STOP_LOSS_PCT', DEFAULT_LIMITS.stopLossPct, 0.01, 0.5),
    maxDailyLossPct: num('RISK_MAX_DAILY_LOSS_PCT', DEFAULT_LIMITS.maxDailyLossPct, 0.001, 0.5),
    maxDrawdownPct: num('RISK_MAX_DRAWDOWN_PCT', DEFAULT_LIMITS.maxDrawdownPct, 0.01, 0.9),
    maxTradesPerDay: Math.floor(num('RISK_MAX_TRADES_PER_DAY', DEFAULT_LIMITS.maxTradesPerDay, 1, 100)),
    maxOpenPositions: Math.floor(num('RISK_MAX_OPEN_POSITIONS', DEFAULT_LIMITS.maxOpenPositions, 1, 100)),
  }
}

export interface Position {
  ticker: string
  shares: number
  avgPrice: number
  stopPrice: number
  openedAt: string
}

export interface AccountSnapshot {
  cash: number
  positions: Record<string, Position>
  /** Equity at the start of the current trading day */
  dayStartEquity: number
  /** Highest end-of-check equity seen */
  peakEquity: number
  tradesToday: number
  killSwitch: boolean
  /** Set when the drawdown limit trips; cleared only by a manual reset */
  haltedReason: string | null
}

export interface OrderRequest {
  side: 'BUY' | 'SELL'
  ticker: string
  shares: number
  price: number
  /** Stop-loss exits must always be allowed out, even when halted */
  reason: 'rule' | 'stop' | 'manual'
}

export interface GuardResult {
  allowed: boolean
  reasons: string[]
}

export function equityOf(account: AccountSnapshot, prices: Record<string, number>): number {
  return account.cash + Object.values(account.positions)
    .reduce((s, p) => s + p.shares * (prices[p.ticker] ?? p.avgPrice), 0)
}

/** Shares to buy so that hitting the stop loses at most riskPerTradePct of equity, capped by position size and cash. */
export function sizePosition(equity: number, cash: number, price: number, limits: RiskLimits): number {
  if (!(price > 0) || !(equity > 0)) return 0
  const byRisk = (equity * limits.riskPerTradePct) / (price * limits.stopLossPct)
  const byCap = (equity * limits.maxPositionPct) / price
  const byCash = Math.max(cash, 0) / price
  return Math.max(0, Math.floor(Math.min(byRisk, byCap, byCash)))
}

/** Account-level halts that apply before any new buy. */
export function accountHalts(account: AccountSnapshot, equity: number, limits: RiskLimits): string[] {
  const reasons: string[] = []
  if (account.killSwitch) reasons.push('Kill switch is on.')
  if (account.haltedReason) reasons.push(`Trading halted: ${account.haltedReason}`)
  if (account.dayStartEquity > 0) {
    const dayLoss = (account.dayStartEquity - equity) / account.dayStartEquity
    if (dayLoss >= limits.maxDailyLossPct) {
      reasons.push(`Daily loss ${(dayLoss * 100).toFixed(2)}% hit the ${(limits.maxDailyLossPct * 100).toFixed(1)}% limit.`)
    }
  }
  if (account.peakEquity > 0) {
    const dd = (account.peakEquity - equity) / account.peakEquity
    if (dd >= limits.maxDrawdownPct) {
      reasons.push(`Drawdown ${(dd * 100).toFixed(2)}% hit the ${(limits.maxDrawdownPct * 100).toFixed(1)}% limit.`)
    }
  }
  return reasons
}

export function checkOrder(
  account: AccountSnapshot,
  order: OrderRequest,
  prices: Record<string, number>,
  limits: RiskLimits,
): GuardResult {
  const reasons: string[] = []
  if (!(order.shares > 0) || !(order.price > 0)) {
    return { allowed: false, reasons: ['Order needs a positive share count and price.'] }
  }

  if (order.side === 'SELL') {
    const held = account.positions[order.ticker]?.shares ?? 0
    if (order.shares > held + 1e-9) return { allowed: false, reasons: [`Cannot sell ${order.shares} ${order.ticker}; only ${held} held (no short selling).`] }
    // Exits stay open even when halted: the kill switch stops new risk, it must not trap you in a position
    if (account.killSwitch && order.reason === 'rule') {
      return { allowed: false, reasons: ['Kill switch is on; only stop-loss and manual exits are allowed.'] }
    }
    return { allowed: true, reasons: [] }
  }

  const equity = equityOf(account, prices)
  reasons.push(...accountHalts(account, equity, limits))

  if (account.tradesToday >= limits.maxTradesPerDay) reasons.push(`Already made ${account.tradesToday} trades today (limit ${limits.maxTradesPerDay}).`)

  const isNew = !account.positions[order.ticker]
  if (isNew && Object.keys(account.positions).length >= limits.maxOpenPositions) {
    reasons.push(`Already holding ${limits.maxOpenPositions} positions.`)
  }

  const cost = order.shares * order.price
  if (cost > account.cash + 1e-6) reasons.push(`Not enough cash: need $${cost.toFixed(2)}, have $${account.cash.toFixed(2)}.`)

  const existing = account.positions[order.ticker]
  const positionValue = cost + (existing ? existing.shares * (prices[order.ticker] ?? existing.avgPrice) : 0)
  if (equity > 0 && positionValue / equity > limits.maxPositionPct + 1e-9) {
    reasons.push(`Position would be ${((positionValue / equity) * 100).toFixed(1)}% of equity (limit ${(limits.maxPositionPct * 100).toFixed(0)}%).`)
  }

  return { allowed: reasons.length === 0, reasons }
}

/** Positions whose stop has been hit at the given prices. */
export function triggeredStops(account: AccountSnapshot, prices: Record<string, number>): Position[] {
  return Object.values(account.positions).filter(p => prices[p.ticker] != null && prices[p.ticker] <= p.stopPrice)
}
