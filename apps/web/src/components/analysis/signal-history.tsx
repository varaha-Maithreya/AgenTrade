import type { Signal } from '@/lib/api'
import { formatScore, scoreColor, scoreBgColor, formatRelativeTime, sentimentColor } from '@/lib/utils'

interface Props {
  signals?: Signal[]
}

export function SignalHistory({ signals }: Props) {
  const signalList = Array.isArray(signals) ? signals : []

  if (!signalList.length) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4">
        <h2 className="text-sm font-medium text-text-secondary">Signal History</h2>
        <p className="text-xs text-text-muted mt-2">No signals generated yet for this ticker</p>
      </div>
    )
  }

  return (
    <div className="bg-bg-card border border-border rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-border">
        <h2 className="text-sm font-medium text-text-secondary">Signal History ({signalList.length})</h2>
      </div>
      <div className="divide-y divide-border-subtle">
        {signalList.map(s => (
          <div key={s.id} className="grid grid-cols-12 gap-2 px-4 py-2 text-xs items-center">
            <div className={`col-span-1 font-bold tabular-nums ${scoreColor(s.score)}`}>
              {formatScore(s.score)}
            </div>
            <div className="col-span-1">
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${scoreBgColor(s.score)}`}>
                {s.label}
              </span>
            </div>
            <div className="col-span-6 text-text-secondary truncate">{s.headline}</div>
            <div className={`col-span-1 text-center tabular-nums ${sentimentColor(s.sentiment)}`}>
              {(s.sentiment * 100).toFixed(0)}
            </div>
            <div className="col-span-1 text-center tabular-nums text-text-muted">
              {(s.relevance * 100).toFixed(0)}
            </div>
            <div className="col-span-2 text-right text-text-muted">
              {formatRelativeTime(s.generatedAt)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
