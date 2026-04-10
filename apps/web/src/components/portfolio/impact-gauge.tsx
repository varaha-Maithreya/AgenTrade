import type { PortfolioImpact } from '@/lib/api'
import { formatScore, scoreColor } from '@/lib/utils'

interface Props {
  impact: PortfolioImpact | null
  holdingCount: number
}

export function ImpactGauge({ impact, holdingCount }: Props) {
  if (!impact) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4 h-full flex items-center justify-center">
        <span className="text-xs text-text-muted">Add holdings to see portfolio impact</span>
      </div>
    )
  }

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4 h-full">
      <h2 className="text-sm font-medium text-text-secondary mb-3">Portfolio Impact</h2>

      <div className="text-center mb-4">
        <div className={`text-4xl font-bold tabular-nums ${scoreColor(impact.netScore)}`}>
          {formatScore(impact.netScore)}
        </div>
        <div className={`text-xs font-medium mt-1 ${scoreColor(impact.netScore)}`}>
          {impact.label}
        </div>
        <div className="text-[10px] text-text-muted mt-1">{holdingCount} holdings</div>
      </div>

      {/* Score bar */}
      <div className="w-full h-2 bg-bg-tertiary rounded-full overflow-hidden mb-4">
        <div
          className={`h-full rounded-full ${
            impact.netScore >= 60 ? 'bg-bullish' :
            impact.netScore >= 40 ? 'bg-caution' :
            'bg-bearish'
          }`}
          style={{ width: `${impact.netScore}%` }}
        />
      </div>

      {/* Individual contributions */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-medium text-text-muted mb-1">Holding Contributions</div>
        {(impact.breakdown ?? []).map(h => (
          <div key={h.ticker} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-accent">{h.ticker}</span>
              <span className="text-text-muted text-[10px]">{(h.weight * 100).toFixed(0)}%</span>
            </div>
            <span className={`tabular-nums font-medium ${scoreColor(h.score)}`}>
              {h.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
