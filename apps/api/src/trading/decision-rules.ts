/**
 * Plain, testable trading rules. No LLM is involved in any decision here:
 * the same inputs always give the same answer, and every answer says why.
 */

export type RuleDecision = 'BUY' | 'SELL' | 'HOLD'

export interface EntryRuleInputs {
  regime: 'BULL' | 'BEAR' | 'NEUTRAL' | null
  /** Current annualised volatility, % */
  volatility: number | null
  /** Long-run annualised volatility, % */
  longRunVolatility: number | null
  close: number | null
  sma200: number | null
  /** Today's volume z-score vs. the last 50 days */
  volumeZ: number | null
  /** Today's volume / 50-day average volume */
  volumeRatio: number | null
}

export interface RuleResult {
  decision: RuleDecision
  reasons: string[]
}

export const RULE_THRESHOLDS = {
  /** Volatility counts as stable when it is at most this multiple of its long-run level */
  maxVolRatio: 1.2,
  minVolumeZ: 2.0,
  minVolumeRatio: 1.5,
}

/**
 * Entry: BULL regime, volatility stable or falling, price above its 200-day
 * average, and a volume spike confirming interest. Exit: BEAR regime or price
 * below the 200-day average. Missing data always means HOLD.
 */
export function evaluateTrendRule(inputs: EntryRuleInputs, holding: boolean): RuleResult {
  const reasons: string[] = []
  const { regime, volatility, longRunVolatility, close, sma200, volumeZ, volumeRatio } = inputs

  if (close == null || sma200 == null || regime == null) {
    return { decision: 'HOLD', reasons: ['Not enough data (need regime, price and 200-day average).'] }
  }

  const aboveTrend = close > sma200
  reasons.push(`Price ${close.toFixed(2)} is ${aboveTrend ? 'above' : 'below'} its 200-day average ${sma200.toFixed(2)}.`)
  reasons.push(`Regime is ${regime}.`)

  if (holding) {
    if (regime === 'BEAR' || !aboveTrend) {
      return { decision: 'SELL', reasons: [...reasons, 'Exit: trend has broken.'] }
    }
    return { decision: 'HOLD', reasons: [...reasons, 'Keep holding: trend intact.'] }
  }

  if (regime !== 'BULL') return { decision: 'HOLD', reasons: [...reasons, 'No entry: regime is not BULL.'] }
  if (!aboveTrend) return { decision: 'HOLD', reasons: [...reasons, 'No entry: price is below trend.'] }

  if (volatility == null || longRunVolatility == null || longRunVolatility <= 0) {
    return { decision: 'HOLD', reasons: [...reasons, 'No entry: volatility unavailable.'] }
  }
  const volRatio = volatility / longRunVolatility
  reasons.push(`Volatility ${volatility.toFixed(1)}% vs long-run ${longRunVolatility.toFixed(1)}%.`)
  if (volRatio > RULE_THRESHOLDS.maxVolRatio) {
    return { decision: 'HOLD', reasons: [...reasons, 'No entry: volatility is elevated.'] }
  }

  const volumeConfirms =
    (volumeZ != null && volumeZ >= RULE_THRESHOLDS.minVolumeZ) ||
    (volumeRatio != null && volumeRatio >= RULE_THRESHOLDS.minVolumeRatio)
  reasons.push(`Volume z-score ${volumeZ?.toFixed(2) ?? 'n/a'}, ratio ${volumeRatio?.toFixed(2) ?? 'n/a'}.`)
  if (!volumeConfirms) {
    return { decision: 'HOLD', reasons: [...reasons, 'No entry: no volume confirmation.'] }
  }

  return { decision: 'BUY', reasons: [...reasons, 'Entry: all conditions met.'] }
}

/** 200-day average and 50-day volume statistics from daily bars (oldest first). */
export function trendInputsFromBars(bars: { close: number; volume: number }[]): Pick<EntryRuleInputs, 'close' | 'sma200' | 'volumeZ' | 'volumeRatio'> {
  const n = bars.length
  const close = n > 0 ? bars[n - 1].close : null
  const sma200 = n >= 200 ? bars.slice(n - 200).reduce((s, b) => s + b.close, 0) / 200 : null

  let volumeZ: number | null = null
  let volumeRatio: number | null = null
  if (n >= 51) {
    const window = bars.slice(n - 51, n - 1).map(b => b.volume)
    const mean = window.reduce((a, b) => a + b, 0) / window.length
    const sd = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / (window.length - 1))
    const today = bars[n - 1].volume
    volumeZ = sd > 0 ? (today - mean) / sd : null
    volumeRatio = mean > 0 ? today / mean : null
  }
  return { close, sma200, volumeZ, volumeRatio }
}

/**
 * Read an LLM "risk officer" reply. Only an explicit approval with no veto or
 * negation counts; anything unclear is a veto. Plain `includes('APPROVED')`
 * treated "NOT APPROVED" as approval.
 */
export function parseRiskVerdict(text: string | null | undefined): 'APPROVED' | 'VETO' {
  const t = String(text ?? '').toUpperCase()
  if (!t.trim()) return 'VETO'
  if (/\bVETO(ED)?\b/.test(t)) return 'VETO'
  if (/\b(NOT|NO|NEVER|CANNOT|CAN'T|WON'T|DON'T|DO NOT)\s+(BE\s+)?APPROVE[DS]?\b/.test(t)) return 'VETO'
  if (/\b(DISAPPROVE[DS]?|UNAPPROVED|REJECT(ED)?|DENIED)\b/.test(t)) return 'VETO'
  return /\bAPPROVE[DS]?\b/.test(t) ? 'APPROVED' : 'VETO'
}
