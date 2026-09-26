import type { MultiFactorScore, FundamentalData } from '@/lib/api'
import { formatScore, scoreColor } from '@/lib/utils'

interface Props {
  mf: MultiFactorScore | null
  fundamental: FundamentalData | null
}

export function FactorBreakdown({ mf, fundamental }: Props) {
  if (!mf) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4 h-full flex items-center justify-center">
        <span className="text-xs text-text-muted">Multi-factor score not computed yet</span>
      </div>
    )
  }

  const factors = [
    { label: 'News Sentiment', value: mf.newsScore, weight: 30 },
    { label: 'Technical', value: mf.technicalScore, weight: 25 },
    { label: 'Volume', value: mf.volumeScore, weight: 15 },
    { label: 'Candlestick', value: mf.candleScore, weight: 15 },
    { label: 'Valuation', value: mf.valuationScore, weight: 15 },
  ]

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4 h-full">
      <h2 className="text-sm font-medium text-text-secondary mb-3">Multi-Factor Score</h2>

      {/* Overall score */}
      <div className="text-center mb-4">
        <div className={`text-4xl font-bold tabular-nums ${scoreColor(mf.finalScore)}`}>
          {formatScore(mf.finalScore)}
        </div>
        <div className="text-xs text-text-muted mt-1">
          {mf.label} · {(mf.confidence * 100)?.toFixed(0) ?? '0'}% confidence
        </div>
      </div>

      {/* Factor bars */}
      <div className="space-y-2.5">
        {factors.map(f => (
          <div key={f.label}>
            <div className="flex justify-between text-[10px] mb-1">
              <span className="text-text-muted">{f.label} ({f.weight}%)</span>
              <span className={`font-medium tabular-nums ${scoreColor(f.value)}`}>
                {formatScore(f.value)}
              </span>
            </div>
            <div className="w-full h-1.5 bg-bg-tertiary rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  f.value >= 60 ? 'bg-bullish' :
                  f.value >= 40 ? 'bg-caution' :
                  'bg-bearish'
                }`}
                style={{ width: `${f.value}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Conflicts */}
      {mf.conflicts?.length > 0 && (
        <div className="mt-4 pt-3 border-t border-border-subtle">
          <div className="text-[10px] font-medium text-caution mb-1">⚠ Conflicting Signals</div>
          {mf.conflicts.map((c, i) => (
            <div key={i} className="text-[10px] text-text-muted">{c}</div>
          ))}
        </div>
      )}

      {/* Key fundamentals */}
      {fundamental ? (
        <div className="mt-4 pt-3 border-t border-border-subtle">
          <div className="text-[10px] font-medium text-text-muted mb-2 uppercase tracking-widest">
            Fundamentals
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[10px]">
            <div className="flex justify-between">
              <span className="text-text-muted">P/E Ratio</span>
              <span className="tabular-nums">{fundamental.peRatio?.toFixed(1) ?? '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Fwd P/E</span>
              <span className="tabular-nums">{fundamental.forwardPE?.toFixed(1) ?? '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Rev Growth</span>
              <span className={`tabular-nums ${(fundamental.revenueGrowth || 0) >= 0 ? 'text-bullish' : 'text-bearish'}`}>
                {fundamental.revenueGrowth ? `${(fundamental.revenueGrowth * 100).toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">ROE</span>
              <span className="tabular-nums">{fundamental.roe ? `${(fundamental.roe * 100).toFixed(1)}%` : '—'}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 pt-3 border-t border-border-subtle flex flex-col items-center justify-center py-2">
          <span className="text-[10px] text-text-muted italic">Fundamental data unavailable</span>
        </div>
      )}
    </div>
  )
}
