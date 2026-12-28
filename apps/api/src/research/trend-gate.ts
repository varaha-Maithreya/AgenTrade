/**
 * Pre-trade gate: before the paper loop buys a ticker, replay a price-only
 * version of the live trend rule over the ticker's history and require it to
 * have held up, especially in the most recent 30% it was never tuned on.
 *
 * The live rule needs the HMM regime and GARCH volatility, which are too slow
 * to refit for every day of ten years. The replay uses close stand-ins:
 * - regime BULL  ~ 50-day average above where it was 20 days ago, and price above the 200-day average
 * - volatility   ~ 20-day realised volatility vs 252-day realised volatility
 * - volume spike, 200-day average and the exit are the same as the live rule
 */
import {
  Action, Bar, EquityMetrics, equityMetrics, simulate, splitPeriods, tradeStats,
} from '../quant/backtest-engine'
import { RULE_THRESHOLDS } from '../trading/decision-rules'

export function trendRuleActions(bars: Bar[], volumes: number[]): Action[] {
  const n = bars.length
  const closes = bars.map(b => b.close)
  const actions: Action[] = bars.map(() => null)
  const rets: number[] = closes.map((c, i) => (i > 0 && closes[i - 1] > 0 ? Math.log(c / closes[i - 1]) : 0))
  const sma = (end: number, p: number) => {
    let s = 0
    for (let k = end - p + 1; k <= end; k++) s += closes[k]
    return s / p
  }
  const rv = (end: number, p: number) => {
    const xs = rets.slice(end - p + 1, end + 1)
    const m = xs.reduce((a, b) => a + b, 0) / xs.length
    return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1))
  }

  let holding = false
  for (let i = 252; i < n; i++) {
    const sma200 = sma(i, 200)
    const above = closes[i] > sma200
    if (holding) {
      const bear = sma(i, 50) < sma(i - 20, 50) && sma(i, 50) < sma200
      if (!above || bear) { actions[i] = 'SELL'; holding = false }
      continue
    }
    const bull = above && sma(i, 50) > sma(i - 20, 50)
    if (!bull) continue
    const longVol = rv(i, 252)
    if (!(longVol > 0) || rv(i, 20) / longVol > RULE_THRESHOLDS.maxVolRatio) continue
    const win = volumes.slice(i - 50, i)
    const m = win.reduce((a, b) => a + b, 0) / win.length
    const s = Math.sqrt(win.reduce((a, b) => a + (b - m) ** 2, 0) / (win.length - 1))
    const z = s > 0 ? (volumes[i] - m) / s : 0
    const ratio = m > 0 ? volumes[i] / m : 0
    if (z >= RULE_THRESHOLDS.minVolumeZ || ratio >= RULE_THRESHOLDS.minVolumeRatio) {
      actions[i] = 'BUY'
      holding = true
    }
  }
  return actions
}

export const GATE_RULES = {
  minYears: 5,
  minTrades: 5,
  /** Held-out Sharpe of the rule must be above this */
  minHeldOutSharpe: 0,
  /** Full-period Sharpe must be at least this share of buy-and-hold's, unless drawdown is much smaller */
  minSharpeVsHold: 0.75,
  /** ...or the rule's max drawdown is at most this share of buy-and-hold's */
  maxDrawdownVsHold: 0.6,
}

export interface GateResult {
  ticker: string
  pass: boolean
  reasons: string[]
  years: number
  trades: number
  rule: EquityMetrics | null
  buyAndHold: EquityMetrics | null
  heldOut: { splitDate: string; rule: EquityMetrics; buyAndHold: EquityMetrics | null } | null
  checkedAt: string
}

const r2 = (m: EquityMetrics): EquityMetrics => ({
  totalReturn: +m.totalReturn.toFixed(2), cagr: +m.cagr.toFixed(2), sharpeRatio: +m.sharpeRatio.toFixed(2),
  maxDrawdown: +m.maxDrawdown.toFixed(2), volatility: +m.volatility.toFixed(2),
})

export function evaluateGate(ticker: string, bars: Bar[], volumes: number[], allocation = 1): GateResult {
  const checkedAt = new Date().toISOString()
  const years = bars.length > 1 ? (bars[bars.length - 1].date.getTime() - bars[0].date.getTime()) / (365.25 * 86_400_000) : 0
  const base: GateResult = { ticker, pass: false, reasons: [], years: +years.toFixed(1), trades: 0, rule: null, buyAndHold: null, heldOut: null, checkedAt }
  if (years < GATE_RULES.minYears || bars.length < 300) {
    return { ...base, reasons: [`Only ${years.toFixed(1)} years of history; the gate needs ${GATE_RULES.minYears}. Download more history first.`] }
  }

  const sim = simulate(bars, trendRuleActions(bars, volumes), { initialCapital: 10_000, allocation })
  const hold = simulate(bars, bars.map(() => null), { initialCapital: 10_000, enterAtStart: true })
  const rule = equityMetrics(sim.equity, 10_000)
  const bh = equityMetrics(hold.equity, 10_000)
  const trades = tradeStats(sim.trades).totalTrades
  const split = splitPeriods(sim.equity)
  const splitHold = splitPeriods(hold.equity)

  const reasons: string[] = []
  let pass = true
  if (trades < GATE_RULES.minTrades) {
    pass = false
    reasons.push(`The rule traded only ${trades} times in ${years.toFixed(0)} years, too few to judge.`)
  }
  if (!split || split.outOfSample.sharpeRatio <= GATE_RULES.minHeldOutSharpe) {
    pass = false
    reasons.push(`In the held-out period the rule's Sharpe was ${split ? split.outOfSample.sharpeRatio.toFixed(2) : 'n/a'}; it needs to be above ${GATE_RULES.minHeldOutSharpe}.`)
  } else {
    reasons.push(`Held-out Sharpe ${split.outOfSample.sharpeRatio.toFixed(2)} (buy and hold ${splitHold ? splitHold.outOfSample.sharpeRatio.toFixed(2) : 'n/a'}).`)
  }
  const sharpeOk = bh.sharpeRatio <= 0 || rule.sharpeRatio >= bh.sharpeRatio * GATE_RULES.minSharpeVsHold
  const ddOk = bh.maxDrawdown > 0 && rule.maxDrawdown <= bh.maxDrawdown * GATE_RULES.maxDrawdownVsHold
  if (!sharpeOk && !ddOk) {
    pass = false
    reasons.push(`Over the full period the rule's Sharpe ${rule.sharpeRatio.toFixed(2)} trailed buy and hold's ${bh.sharpeRatio.toFixed(2)} without cutting drawdown enough (${rule.maxDrawdown.toFixed(0)}% vs ${bh.maxDrawdown.toFixed(0)}%).`)
  } else {
    reasons.push(`Full period: Sharpe ${rule.sharpeRatio.toFixed(2)} vs ${bh.sharpeRatio.toFixed(2)}, max drawdown ${rule.maxDrawdown.toFixed(0)}% vs ${bh.maxDrawdown.toFixed(0)}% for buy and hold.`)
  }

  return {
    ...base,
    pass,
    reasons,
    trades,
    rule: r2(rule),
    buyAndHold: r2(bh),
    heldOut: split ? { splitDate: split.splitDate, rule: r2(split.outOfSample), buyAndHold: splitHold ? r2(splitHold.outOfSample) : null } : null,
  }
}
