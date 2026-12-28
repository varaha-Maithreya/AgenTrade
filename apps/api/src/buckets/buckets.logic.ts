/**
 * Portfolio buckets: split money into a few buckets (for example a core index
 * fund, growth leaders and a small speculative sleeve), each with a target
 * share of the total. Pure functions so the maths is testable.
 *
 * Templates are educational starting points, not personal advice.
 */

export type BucketRole = 'core' | 'growth' | 'thematic' | 'speculative' | 'cash'

export interface BucketTicker {
  ticker: string
  /** Relative weight inside the bucket; normalised, so 1/1/1 means equal */
  weight: number
}

export interface Bucket {
  id: string
  name: string
  role: BucketRole
  /** Target share of the whole plan, 0..100 */
  targetPct: number
  /** Warn when any single stock in this bucket exceeds this share of the whole plan */
  maxSinglePct?: number
  description?: string
  tickers: BucketTicker[]
}

export interface BucketTemplate {
  id: string
  name: string
  summary: string
  buckets: Bucket[]
}

export const BUCKET_TEMPLATES: BucketTemplate[] = [
  {
    id: 'core-satellite-growth',
    name: 'Core + growth satellite',
    summary: 'Most money in a total-market index fund, with a growth sleeve and a small high-growth satellite on top.',
    buckets: [
      { id: 'core', name: 'Core index', role: 'core', targetPct: 60, description: 'Whole-market fund. The part that does not need watching.', tickers: [{ ticker: 'VTI', weight: 1 }] },
      { id: 'growth', name: 'Growth leaders', role: 'growth', targetPct: 25, maxSinglePct: 10, description: 'Large, profitable growth companies or a growth ETF.', tickers: [{ ticker: 'QQQM', weight: 1 }] },
      { id: 'high-growth', name: 'High-growth picks', role: 'thematic', targetPct: 10, maxSinglePct: 5, description: 'Individual high-growth stocks. Small, so one bad pick cannot sink the plan.', tickers: [] },
      { id: 'cash', name: 'Cash buffer', role: 'cash', targetPct: 5, description: 'Dry powder for rebalancing and emergencies.', tickers: [] },
    ],
  },
  {
    id: 'aggressive-growth',
    name: 'Aggressive growth',
    summary: 'For a long horizon and a stomach for 30-50% drops. Still anchored by an index core.',
    buckets: [
      { id: 'core', name: 'Core index', role: 'core', targetPct: 40, tickers: [{ ticker: 'VTI', weight: 1 }] },
      { id: 'growth-etf', name: 'Growth ETFs', role: 'growth', targetPct: 30, tickers: [{ ticker: 'VUG', weight: 1 }, { ticker: 'QQQM', weight: 1 }] },
      { id: 'high-growth', name: 'High-growth picks', role: 'thematic', targetPct: 25, maxSinglePct: 8, tickers: [] },
      { id: 'speculative', name: 'Speculative', role: 'speculative', targetPct: 5, maxSinglePct: 2.5, description: 'Money you can afford to lose entirely.', tickers: [] },
    ],
  },
  {
    id: 'three-fund-growth-tilt',
    name: 'Three-fund with growth tilt',
    summary: 'US market, international and a growth tilt. No single stocks.',
    buckets: [
      { id: 'us', name: 'US total market', role: 'core', targetPct: 55, tickers: [{ ticker: 'VTI', weight: 1 }] },
      { id: 'intl', name: 'International', role: 'core', targetPct: 20, tickers: [{ ticker: 'VXUS', weight: 1 }] },
      { id: 'growth', name: 'Growth tilt', role: 'growth', targetPct: 25, tickers: [{ ticker: 'VUG', weight: 1 }] },
    ],
  },
]

export interface Holding {
  ticker: string
  value: number
}

export interface BucketAnalysis {
  id: string
  name: string
  role: BucketRole
  targetPct: number
  actualPct: number
  value: number
  targetValue: number
  /** Positive = buy this many dollars to reach target; negative = trim */
  gap: number
  holdings: { ticker: string; value: number; pctOfPlan: number }[]
}

export interface PlanAnalysis {
  totalValue: number
  buckets: BucketAnalysis[]
  unassigned: { ticker: string; value: number; pctOfPlan: number }[]
  /** Where new money should go so buckets drift back toward target without selling */
  newMoney: { amount: number; allocations: { bucketId: string; bucketName: string; amount: number; suggestedTicker: string | null }[] } | null
  warnings: string[]
}

export function validateBuckets(buckets: Bucket[]): string[] {
  const errors: string[] = []
  if (!Array.isArray(buckets) || buckets.length === 0) return ['Add at least one bucket.']
  const total = buckets.reduce((s, b) => s + (Number(b.targetPct) || 0), 0)
  if (Math.abs(total - 100) > 0.5) errors.push(`Bucket targets add up to ${total.toFixed(1)}%; they must add up to 100%.`)
  const ids = new Set<string>()
  const owner = new Map<string, string>()
  for (const b of buckets) {
    if (!b.id || !b.name) errors.push('Every bucket needs an id and a name.')
    if (ids.has(b.id)) errors.push(`Duplicate bucket id "${b.id}".`)
    ids.add(b.id)
    if (!(b.targetPct >= 0 && b.targetPct <= 100)) errors.push(`${b.name}: target must be between 0 and 100.`)
    for (const t of b.tickers ?? []) {
      const sym = String(t.ticker || '').toUpperCase()
      if (!/^[A-Z0-9.\-]{1,10}$/.test(sym)) errors.push(`${b.name}: "${t.ticker}" is not a valid ticker.`)
      if (!(t.weight > 0)) errors.push(`${b.name}: ${sym} needs a positive weight.`)
      if (owner.has(sym) && owner.get(sym) !== b.id) errors.push(`${sym} is in more than one bucket.`)
      owner.set(sym, b.id)
    }
  }
  return errors
}

/** Clean user input: upper-case tickers, merge duplicates, drop empty weights. */
export function normalizeBuckets(buckets: Bucket[]): Bucket[] {
  return buckets.map(b => {
    const merged = new Map<string, number>()
    for (const t of b.tickers ?? []) {
      const sym = String(t.ticker || '').trim().toUpperCase()
      if (sym) merged.set(sym, (merged.get(sym) ?? 0) + Number(t.weight || 0))
    }
    return {
      ...b,
      id: String(b.id).trim(),
      name: String(b.name).trim(),
      targetPct: Number(b.targetPct) || 0,
      maxSinglePct: b.maxSinglePct != null && Number(b.maxSinglePct) > 0 ? Number(b.maxSinglePct) : undefined,
      tickers: [...merged].map(([ticker, weight]) => ({ ticker, weight })),
    }
  })
}

/** Weight of each ticker in the whole plan, 0..1. Cash buckets map to the pseudo-ticker CASH. */
export function planWeights(buckets: Bucket[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const b of buckets) {
    const share = b.targetPct / 100
    if (b.role === 'cash' || b.tickers.length === 0) {
      out.CASH = (out.CASH ?? 0) + share
      continue
    }
    const total = b.tickers.reduce((s, t) => s + t.weight, 0)
    for (const t of b.tickers) out[t.ticker] = (out[t.ticker] ?? 0) + share * (t.weight / total)
  }
  return out
}

const DEFAULT_MAX_SINGLE_STOCK_PCT = 10
const ETF_HINTS = new Set(['VTI', 'VOO', 'SPY', 'IVV', 'QQQ', 'QQQM', 'VUG', 'VXUS', 'SCHG', 'SCHB', 'ITOT', 'FSKAX', 'FXAIX', 'VT', 'IWF', 'MGK', 'VGT', 'XLK', 'SMH', 'BND', 'AGG'])

export function analyzePlan(
  buckets: Bucket[],
  holdings: Holding[],
  opts: { cash?: number; newMoney?: number } = {},
): PlanAnalysis {
  const warnings: string[] = []
  const cash = Math.max(Number(opts.cash) || 0, 0)
  const byTicker = new Map(holdings.filter(h => h.value > 0).map(h => [h.ticker.toUpperCase(), h.value]))
  const totalValue = [...byTicker.values()].reduce((s, v) => s + v, 0) + cash
  const pctOf = (v: number) => (totalValue > 0 ? (v / totalValue) * 100 : 0)

  const assigned = new Set<string>()
  const analyses: BucketAnalysis[] = buckets.map(b => {
    const hs = b.tickers
      .map(t => ({ ticker: t.ticker, value: byTicker.get(t.ticker) ?? 0 }))
      .map(h => ({ ...h, pctOfPlan: pctOf(h.value) }))
    hs.forEach(h => assigned.add(h.ticker))
    const value = hs.reduce((s, h) => s + h.value, 0) + (b.role === 'cash' ? cash : 0)
    const targetValue = (totalValue * b.targetPct) / 100
    return {
      id: b.id, name: b.name, role: b.role, targetPct: b.targetPct,
      actualPct: pctOf(value), value, targetValue, gap: targetValue - value, holdings: hs,
    }
  })
  if (cash > 0 && !buckets.some(b => b.role === 'cash')) {
    warnings.push(`$${cash.toFixed(0)} of cash is not in any bucket. Add a cash bucket or put it to work.`)
  }

  const unassigned = [...byTicker]
    .filter(([t]) => !assigned.has(t))
    .map(([ticker, value]) => ({ ticker, value, pctOfPlan: pctOf(value) }))
  if (unassigned.length) {
    warnings.push(`${unassigned.map(u => u.ticker).join(', ')} ${unassigned.length === 1 ? 'is' : 'are'} not in any bucket, so the plan can't track ${unassigned.length === 1 ? 'it' : 'them'}.`)
  }

  // Concentration: single stocks (not broad funds) above their limit
  for (const b of buckets) {
    const limit = b.maxSinglePct ?? DEFAULT_MAX_SINGLE_STOCK_PCT
    for (const t of b.tickers) {
      if (ETF_HINTS.has(t.ticker)) continue
      const p = pctOf(byTicker.get(t.ticker) ?? 0)
      if (p > limit) warnings.push(`${t.ticker} is ${p.toFixed(1)}% of the plan, above the ${limit}% single-stock limit for ${b.name}.`)
    }
  }
  for (const u of unassigned) {
    if (!ETF_HINTS.has(u.ticker) && u.pctOfPlan > DEFAULT_MAX_SINGLE_STOCK_PCT) {
      warnings.push(`${u.ticker} is ${u.pctOfPlan.toFixed(1)}% of the plan, above a ${DEFAULT_MAX_SINGLE_STOCK_PCT}% single-stock limit.`)
    }
  }
  for (const a of analyses) {
    if (Math.abs(a.actualPct - a.targetPct) >= 5) {
      warnings.push(`${a.name} is at ${a.actualPct.toFixed(1)}% vs a ${a.targetPct}% target.`)
    }
  }

  // New money: fill the most underweight buckets first, measured against the plan after the deposit
  let newMoney: PlanAnalysis['newMoney'] = null
  const amount = Math.max(Number(opts.newMoney) || 0, 0)
  if (amount > 0) {
    const after = totalValue + amount
    const needs = analyses.map(a => ({ a, need: Math.max((after * a.targetPct) / 100 - a.value, 0) }))
    const totalNeed = needs.reduce((s, n) => s + n.need, 0)
    const allocations = needs
      .map(({ a, need }) => {
        const share = totalNeed > 0 ? (need / totalNeed) * amount : (amount * a.targetPct) / 100
        const bucket = buckets.find(b => b.id === a.id)!
        const top = [...bucket.tickers].sort((x, y) => y.weight - x.weight)[0]
        return { bucketId: a.id, bucketName: a.name, amount: Math.round(share * 100) / 100, suggestedTicker: bucket.role === 'cash' ? null : top?.ticker ?? null }
      })
      .filter(x => x.amount >= 0.01)
    newMoney = { amount, allocations }
  }

  return { totalValue, buckets: analyses, unassigned, newMoney, warnings }
}
