/**
 * Signal lab: turns news, insider filings, earnings surprises, short and dark
 * pool data and price/volume into daily "cue" series, then checks whether
 * each cue actually predicted forward returns.
 *
 * The point is to keep only cues with evidence. A cue is promoted only when
 * it pointed the same way in the first 70% of history (where its direction is
 * chosen) and in the untouched last 30%, with a t-stat of at least 2 in that
 * held-out part. Everything here is pure so it can be tested without data.
 *
 * No-lookahead conventions:
 * - Every event (article, filing, earnings report) is assigned to the first
 *   trading day strictly AFTER its date, because the time of day is unknown.
 * - A cue at day i only uses bars up to and including i.
 * - Forward returns run from the close of day i to the close of day i+h.
 * - In-sample observations whose forward window crosses into the held-out
 *   period are dropped (an embargo), so the two halves never overlap.
 */

export interface DailyBar {
  date: string // YYYY-MM-DD
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface NewsPoint { date: string; sentiment: number; weight: number }
export interface InsiderPoint { date: string; insider: string; side: 'BUY' | 'SELL' }
export interface EarningsPoint { date: string; surprisePct: number }
export interface ShortPoint { date: string; darkPoolPct: number | null; shortRatio: number | null }

export interface TickerData {
  ticker: string
  bars: DailyBar[]
  news?: NewsPoint[]
  insiders?: InsiderPoint[]
  earnings?: EarningsPoint[]
  shorts?: ShortPoint[]
}

export type CueKey =
  | 'sentiment_trend'
  | 'sentiment_divergence'
  | 'news_attention'
  | 'insider_cluster'
  | 'earnings_drift'
  | 'short_pressure'
  | 'dark_pool_z'
  | 'momentum_12_1'
  | 'volume_accumulation'
  | 'trend_strength'
  | 'short_reversal'

export interface CueInfo {
  key: CueKey
  label: string
  family: 'sentiment' | 'hidden' | 'price'
  description: string
}

export const CUES: CueInfo[] = [
  { key: 'sentiment_trend', label: 'Sentiment trend', family: 'sentiment', description: 'Recent news tone (about a week) minus the slower tone (about a month). Positive when coverage is turning more positive.' },
  { key: 'sentiment_divergence', label: 'Sentiment vs price divergence', family: 'sentiment', description: 'News tone relative to its own history minus the 20-day return relative to its history. Positive when the news is good but the price has not reacted yet.' },
  { key: 'news_attention', label: 'News attention spike', family: 'sentiment', description: 'Articles in the last 5 days vs the usual pace, signed by the tone. A burst of positive coverage is positive.' },
  { key: 'insider_cluster', label: 'Insider buying cluster', family: 'hidden', description: 'Distinct insiders buying on the open market in the last 21 trading days, minus a quarter of the distinct sellers (selling is often routine).' },
  { key: 'earnings_drift', label: 'Post-earnings drift', family: 'hidden', description: 'Size of the last earnings surprise, for 60 trading days after the report. Prices have historically kept drifting after big surprises.' },
  { key: 'short_pressure', label: 'Short interest pressure', family: 'hidden', description: 'Short ratio (days to cover) vs its recent level, sign flipped: rising short interest is negative.' },
  { key: 'dark_pool_z', label: 'Dark pool share', family: 'hidden', description: 'Share of volume printed off-exchange vs its recent level.' },
  { key: 'momentum_12_1', label: '12-1 month momentum', family: 'price', description: 'Return from 12 months ago to 1 month ago. One of the most studied price effects.' },
  { key: 'volume_accumulation', label: 'Volume accumulation', family: 'price', description: 'Up-day volume minus down-day volume over 20 days, as a share of total volume.' },
  { key: 'trend_strength', label: 'Distance from 200-day average', family: 'price', description: 'Close vs its 200-day average.' },
  { key: 'short_reversal', label: 'Short-term reversal', family: 'price', description: 'Minus the 5-day return. Last week’s losers have often bounced.' },
]

type Series = (number | null)[]

// ── Small numeric helpers ─────────────────────────────────────────────────────

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const sd = (xs: number[]) => {
  if (xs.length < 2) return 0
  const m = mean(xs)
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1))
}

/** Rolling z-score of each value against the previous `window` non-null values (excluding itself). */
export function rollingZ(series: Series, window: number, minObs = Math.min(20, window)): Series {
  const out: Series = series.map(() => null)
  const buf: number[] = []
  for (let i = 0; i < series.length; i++) {
    const v = series[i]
    if (v == null) continue
    if (buf.length >= minObs) {
      const s = sd(buf)
      out[i] = s > 0 ? (v - mean(buf)) / s : 0
    }
    buf.push(v)
    if (buf.length > window) buf.shift()
  }
  return out
}

/** Index of the first bar strictly after `date`, or -1. Bars are sorted oldest first. */
export function barIndexAfter(dates: string[], date: string): number {
  let lo = 0, hi = dates.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (dates[mid] <= date) lo = mid + 1
    else hi = mid
  }
  return lo < dates.length ? lo : -1
}

/** Average ranks (ties share their mean rank), 1-based. */
export function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0])
  const r = new Array<number>(xs.length)
  let i = 0
  while (i < idx.length) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++
    const avg = (i + j) / 2 + 1
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg
    i = j + 1
  }
  return r
}

export function pearson(xs: number[], ys: number[]): number {
  if (xs.length < 3) return 0
  const mx = mean(xs), my = mean(ys)
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0
}

export const spearman = (xs: number[], ys: number[]) => pearson(ranks(xs), ranks(ys))

// ── Cue construction ──────────────────────────────────────────────────────────

/** Bucket events onto the trading day after they happened. */
function eventsByBar<T extends { date: string }>(dates: string[], events: T[] | undefined): T[][] {
  const out: T[][] = dates.map(() => [])
  for (const e of events ?? []) {
    const i = barIndexAfter(dates, e.date)
    if (i >= 0) out[i].push(e)
  }
  return out
}

/** Exponentially weighted mean tone; days without news decay the weight but add nothing. */
function ewmaTone(newsByBar: NewsPoint[][], halfLife: number, minWeight: number): Series {
  const decay = Math.pow(0.5, 1 / halfLife)
  let s = 0, w = 0
  return newsByBar.map(items => {
    s *= decay; w *= decay
    for (const n of items) {
      const wt = Math.max(n.weight, 0)
      s += Math.max(-1, Math.min(1, n.sentiment)) * wt
      w += wt
    }
    return w >= minWeight ? s / w : null
  })
}

export function buildCues(data: TickerData): Record<CueKey, Series> {
  const bars = data.bars
  const n = bars.length
  const dates = bars.map(b => b.date)
  const closes = bars.map(b => b.close)
  const empty = (): Series => bars.map(() => null)

  // Price-based cues
  const momentum = empty()
  const trend = empty()
  const reversal = empty()
  const accumulation = empty()
  const ret20 = empty()
  for (let i = 0; i < n; i++) {
    if (i >= 252 && closes[i - 252] > 0) momentum[i] = closes[i - 21] / closes[i - 252] - 1
    if (i >= 199) {
      let sum = 0
      for (let k = i - 199; k <= i; k++) sum += closes[k]
      trend[i] = closes[i] / (sum / 200) - 1
    }
    if (i >= 5 && closes[i - 5] > 0) reversal[i] = -(closes[i] / closes[i - 5] - 1)
    if (i >= 20 && closes[i - 20] > 0) ret20[i] = closes[i] / closes[i - 20] - 1
    if (i >= 20) {
      let signed = 0, total = 0
      for (let k = i - 19; k <= i; k++) {
        const v = bars[k].volume
        total += v
        signed += closes[k] > closes[k - 1] ? v : closes[k] < closes[k - 1] ? -v : 0
      }
      accumulation[i] = total > 0 ? signed / total : null
    }
  }

  // Sentiment cues (null where there is no news to speak of)
  const newsByBar = eventsByBar(dates, data.news)
  const fastTone = ewmaTone(newsByBar, 5, 0.5)
  const slowTone = ewmaTone(newsByBar, 30, 1.5)
  const sentimentTrend = fastTone.map((f, i) => (f != null && slowTone[i] != null ? f - (slowTone[i] as number) : null))
  const toneZ = rollingZ(fastTone, 120)
  const retZ = rollingZ(ret20, 120)
  const divergence = toneZ.map((t, i) => (t != null && retZ[i] != null ? t - (retZ[i] as number) : null))

  const attention = empty()
  const counts = newsByBar.map(x => x.length)
  const hasNews = counts.some(c => c > 0)
  if (hasNews) {
    for (let i = 65; i < n; i++) {
      let recent = 0, prior = 0
      for (let k = i - 4; k <= i; k++) recent += counts[k]
      for (let k = i - 64; k <= i - 5; k++) prior += counts[k]
      const usual = (prior / 60) * 5
      const tone = fastTone[i]
      if (tone == null) { attention[i] = 0; continue }
      attention[i] = Math.sign(tone) * (Math.log1p(recent) - Math.log1p(usual))
    }
  }

  // Insider cluster: distinct buyers vs sellers over the last 21 trading days
  const insider = empty()
  if ((data.insiders?.length ?? 0) > 0) {
    const byBar = eventsByBar(dates, data.insiders)
    for (let i = 0; i < n; i++) {
      const buyers = new Set<string>(), sellers = new Set<string>()
      for (let k = Math.max(0, i - 20); k <= i; k++) {
        for (const e of byBar[k]) (e.side === 'BUY' ? buyers : sellers).add(e.insider)
      }
      insider[i] = buyers.size - 0.25 * sellers.size
    }
  }

  // Earnings drift: last surprise, live for 60 trading days after the report
  const drift = empty()
  if ((data.earnings?.length ?? 0) > 0) {
    const byBar = eventsByBar(dates, data.earnings)
    let last: { at: number; surprise: number } | null = null
    for (let i = 0; i < n; i++) {
      for (const e of byBar[i]) if (Number.isFinite(e.surprisePct)) last = { at: i, surprise: Math.max(-50, Math.min(50, e.surprisePct)) }
      if (last && i - last.at < 60) drift[i] = last.surprise
    }
  }

  // Short interest and dark pool share, carried forward from the last report
  const shortRatio = empty()
  const darkPct = empty()
  if ((data.shorts?.length ?? 0) > 0) {
    const byBar = eventsByBar(dates, data.shorts)
    let sr: number | null = null, dp: number | null = null
    for (let i = 0; i < n; i++) {
      let fresh = false
      for (const e of byBar[i]) {
        if (e.shortRatio != null) { sr = e.shortRatio; fresh = true }
        if (e.darkPoolPct != null) { dp = e.darkPoolPct; fresh = true }
      }
      // Only new reports enter the z-score; carrying a value forward would fake extra observations
      if (fresh) { shortRatio[i] = sr; darkPct[i] = dp }
    }
  }
  const carry = (z: Series, maxGap: number): Series => {
    let last: number | null = null, at = -Infinity
    return z.map((v, i) => {
      if (v != null) { last = v; at = i }
      return last != null && i - at <= maxGap ? last : null
    })
  }
  const shortPressure = carry(rollingZ(shortRatio, 24, 6).map(v => (v == null ? null : -v)), 15)
  const darkZ = carry(rollingZ(darkPct, 60, 10), 5)

  return {
    sentiment_trend: sentimentTrend,
    sentiment_divergence: divergence,
    news_attention: attention,
    insider_cluster: insider,
    earnings_drift: drift,
    short_pressure: shortPressure,
    dark_pool_z: darkZ,
    momentum_12_1: momentum,
    volume_accumulation: accumulation,
    trend_strength: trend,
    short_reversal: reversal,
  }
}

/** Close-to-close return over the next `h` bars, minus the benchmark over the same dates when given. */
export function forwardReturns(bars: DailyBar[], h: number, benchmark?: Map<string, number>): Series {
  return bars.map((b, i) => {
    const j = i + h
    if (j >= bars.length || !(b.close > 0)) return null
    const r = bars[j].close / b.close - 1
    if (!benchmark) return r
    const b0 = benchmark.get(b.date), b1 = benchmark.get(bars[j].date)
    if (!(b0 && b1)) return null
    return r - (b1 / b0 - 1)
  })
}

// ── Evaluation ────────────────────────────────────────────────────────────────

export interface SplitStats {
  observations: number
  /** Observations divided by the horizon, since overlapping windows are not independent */
  effectiveObservations: number
  /** Spearman rank correlation between the cue and the forward return */
  ic: number
  tStat: number
  /** Mean forward return of the top third of cue readings minus the bottom third, % */
  topMinusBottomPct: number
  /** Share of top-third readings followed by a positive (excess) return, % */
  topHitRatePct: number
}

export type Verdict = 'promoted' | 'rejected' | 'insufficient_data'

export interface HorizonResult {
  horizon: number
  inSample: SplitStats | null
  outOfSample: SplitStats | null
  verdict: Verdict
  reason: string
}

export interface CueResult extends CueInfo {
  verdict: Verdict
  /** +1 when higher readings predicted higher returns, -1 when the reverse */
  direction: 1 | -1 | 0
  bestHorizon: number | null
  /** Held-out IC at the best horizon; used as the cue's weight */
  weight: number
  horizons: HorizonResult[]
  /** Distribution of the cue across the whole panel, used to standardise today's reading */
  distribution: { mean: number; sd: number; observations: number }
  coverage: { tickers: number; observations: number }
}

export interface LabOptions {
  horizons?: number[]
  holdoutFraction?: number
  /** Minimum raw observations per split */
  minObservations?: number
  /** Minimum effective observations per split */
  minEffective?: number
  minAbsIc?: number
  minTOut?: number
  minTIn?: number
}

export const LAB_DEFAULTS: Required<LabOptions> = {
  horizons: [5, 20, 60],
  holdoutFraction: 0.3,
  minObservations: 150,
  minEffective: 25,
  minAbsIc: 0.02,
  minTOut: 2,
  minTIn: 1.5,
}

export interface LabReport {
  generatedAt: string
  tickers: string[]
  benchmark: string | null
  splitDate: string | null
  options: Required<LabOptions>
  cues: CueResult[]
  tests: number
  /** Roughly how many cue/horizon tests could pass by luck alone */
  expectedFalsePasses: number
  promoted: CueKey[]
  notes: string[]
}

interface Obs { date: string; endDate: string; x: number; y: number }

function statsFor(obs: Obs[], h: number): SplitStats | null {
  if (obs.length < 3) return null
  const xs = obs.map(o => o.x), ys = obs.map(o => o.y)
  const ic = spearman(xs, ys)
  const eff = obs.length / h
  const tStat = eff > 2 && Math.abs(ic) < 1 ? ic * Math.sqrt((eff - 2) / (1 - ic * ic)) : 0
  const order = obs.map((o, i) => [o.x, i] as const).sort((a, b) => a[0] - b[0])
  const third = Math.floor(obs.length / 3)
  let topMinusBottomPct = 0, topHitRatePct = 0
  if (third > 0) {
    const bottom = order.slice(0, third).map(([, i]) => ys[i])
    const top = order.slice(order.length - third).map(([, i]) => ys[i])
    topMinusBottomPct = (mean(top) - mean(bottom)) * 100
    topHitRatePct = (top.filter(y => y > 0).length / top.length) * 100
  }
  return {
    observations: obs.length,
    effectiveObservations: Math.round(eff),
    ic: round(ic, 4),
    tStat: round(tStat, 2),
    topMinusBottomPct: round(topMinusBottomPct, 2),
    topHitRatePct: round(topHitRatePct, 1),
  }
}

const round = (v: number, d: number) => Number(v.toFixed(d))

function judge(inS: SplitStats | null, outS: SplitStats | null, o: Required<LabOptions>): { verdict: Verdict; reason: string } {
  if (!inS || !outS || inS.observations < o.minObservations || outS.observations < o.minObservations
    || inS.effectiveObservations < o.minEffective || outS.effectiveObservations < o.minEffective) {
    return { verdict: 'insufficient_data', reason: 'Not enough history for this cue at this horizon.' }
  }
  if (Math.sign(inS.ic) !== Math.sign(outS.ic) || inS.ic === 0) {
    return { verdict: 'rejected', reason: 'It pointed the other way in the held-out period.' }
  }
  if (Math.abs(inS.tStat) < o.minTIn) return { verdict: 'rejected', reason: 'Too weak in the first period to pick a direction.' }
  if (Math.abs(outS.ic) < o.minAbsIc || Math.abs(outS.tStat) < o.minTOut) {
    return { verdict: 'rejected', reason: 'Same direction in the held-out period, but too weak to tell from luck.' }
  }
  return { verdict: 'promoted', reason: 'Held up in the held-out period.' }
}

/**
 * Score every cue on a panel of tickers. Observations from all tickers are
 * pooled; the in-sample/held-out split is by calendar date, so the held-out
 * part is always the most recent stretch for every ticker.
 */
export function runSignalLab(panel: TickerData[], benchmarkBars: DailyBar[] | null, options: LabOptions = {}): LabReport {
  const o = { ...LAB_DEFAULTS, ...options }
  const bench = benchmarkBars?.length ? new Map(benchmarkBars.map(b => [b.date, b.close])) : undefined

  const allDates = [...new Set(panel.flatMap(t => t.bars.map(b => b.date)))].sort()
  const splitDate = allDates.length > 10 ? allDates[Math.floor(allDates.length * (1 - o.holdoutFraction))] : null

  const cueSeries = panel.map(t => ({ t, cues: buildCues(t), fwd: o.horizons.map(h => forwardReturns(t.bars, h, bench)) }))

  const cues: CueResult[] = CUES.map(info => {
    const values: number[] = []
    let tickersWithData = 0
    for (const { cues: c } of cueSeries) {
      const vs = c[info.key].filter((v): v is number => v != null && Number.isFinite(v))
      if (vs.length) tickersWithData++
      values.push(...vs)
    }

    const horizons: HorizonResult[] = o.horizons.map((h, hi) => {
      const inObs: Obs[] = [], outObs: Obs[] = []
      for (const { t, cues: c, fwd } of cueSeries) {
        const series = c[info.key]
        const ret = fwd[hi]
        for (let i = 0; i < t.bars.length; i++) {
          const x = series[i], y = ret[i]
          if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue
          const ob: Obs = { date: t.bars[i].date, endDate: t.bars[i + h].date, x, y }
          if (!splitDate) inObs.push(ob)
          else if (ob.date >= splitDate) outObs.push(ob)
          else if (ob.endDate < splitDate) inObs.push(ob) // embargo: in-sample windows end before the split
        }
      }
      const inSample = statsFor(inObs, h)
      const outOfSample = statsFor(outObs, h)
      return { horizon: h, inSample, outOfSample, ...judge(inSample, outOfSample, o) }
    })

    const promoted = horizons.filter(h => h.verdict === 'promoted')
    const best = promoted.sort((a, b) => Math.abs(b.outOfSample!.tStat) - Math.abs(a.outOfSample!.tStat))[0]
    const verdict: Verdict = best ? 'promoted'
      : horizons.every(h => h.verdict === 'insufficient_data') ? 'insufficient_data' : 'rejected'

    return {
      ...info,
      verdict,
      direction: best ? (Math.sign(best.inSample!.ic) as 1 | -1) : 0,
      bestHorizon: best?.horizon ?? null,
      weight: best ? Math.abs(best.outOfSample!.ic) : 0,
      horizons,
      distribution: { mean: values.length ? round(mean(values), 6) : 0, sd: round(sd(values), 6), observations: values.length },
      coverage: { tickers: tickersWithData, observations: values.length },
    }
  })

  const tests = cues.reduce((s, c) => s + c.horizons.filter(h => h.verdict !== 'insufficient_data').length, 0)
  const notes: string[] = []
  if (!bench) notes.push('No benchmark history, so returns are raw rather than excess over the market. Download SPY history for a fairer test.')
  if (panel.length < 5) notes.push('Fewer than 5 tickers. Results from a small panel are fragile; add more tickers from the same universe.')
  const missing = cues.filter(c => c.coverage.observations === 0).map(c => c.label)
  if (missing.length) notes.push(`No stored data for: ${missing.join(', ')}. Those sources need to be ingested over time before they can be tested.`)
  notes.push('Options flow is not tested: only today’s snapshot is stored, so there is no history to check it against.')

  return {
    generatedAt: new Date().toISOString(),
    tickers: panel.map(p => p.ticker),
    benchmark: null,
    splitDate,
    options: o,
    cues,
    tests,
    expectedFalsePasses: round(tests * 0.025, 1),
    promoted: cues.filter(c => c.verdict === 'promoted').map(c => c.key),
    notes,
  }
}

// ── Today's reading ───────────────────────────────────────────────────────────

export interface CueReading {
  key: CueKey
  label: string
  value: number | null
  /** Standardised against the lab's panel, clipped to ±3 */
  z: number | null
  verdict: Verdict
  /** z × direction × weight share; only promoted cues contribute */
  contribution: number
}

export interface CueScore {
  ticker: string
  asOf: string | null
  /** Weighted average of promoted cues' standardised readings, roughly −3..3. Null when no cue is promoted or none has a reading. */
  score: number | null
  stance: 'positive' | 'negative' | 'neutral' | 'no_proven_cues'
  readings: CueReading[]
}

/** Combine today's cue readings using only the cues the lab promoted. */
export function scoreToday(data: TickerData, report: LabReport): CueScore {
  const cues = buildCues(data)
  const last = data.bars.length - 1
  let num = 0, den = 0
  const readings: CueReading[] = report.cues.map(c => {
    const v = last >= 0 ? cues[c.key][last] : null
    const z = v != null && c.distribution.sd > 0 ? Math.max(-3, Math.min(3, (v - c.distribution.mean) / c.distribution.sd)) : null
    let contribution = 0
    if (c.verdict === 'promoted' && z != null) {
      contribution = z * c.direction * c.weight
      num += contribution
      den += c.weight
    }
    return { key: c.key, label: c.label, value: v == null ? null : round(v, 4), z: z == null ? null : round(z, 2), verdict: c.verdict, contribution }
  })
  const score = den > 0 ? round(num / den, 2) : null
  for (const r of readings) r.contribution = den > 0 ? round(r.contribution / den, 3) : 0
  const stance: CueScore['stance'] = score == null ? 'no_proven_cues' : score > 0.5 ? 'positive' : score < -0.5 ? 'negative' : 'neutral'
  return { ticker: data.ticker, asOf: last >= 0 ? data.bars[last].date : null, score, stance, readings }
}
