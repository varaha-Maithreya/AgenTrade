import type { Signal } from '@/lib/api'
import Link from 'next/link'
import { formatScore, scoreColor, scoreBgColor, formatRelativeTime } from '@/lib/utils'

interface Props {
  signals: Signal[]
}

export function SignalFeed({ signals }: Props) {
  return (
    <div className="bg-bg-card border border-border rounded-lg">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <h2 className="text-sm font-medium text-text-secondary">Latest Signals</h2>
        <Link href="/signals" className="text-xs text-accent hover:text-accent-hover">
          View all →
        </Link>
      </div>
      <div className="divide-y divide-border-subtle max-h-96 overflow-y-auto">
        {signals.map(signal => (
          <Link
            key={signal.id}
            href={`/analysis/${signal.ticker}`}
            className="flex items-center gap-3 px-4 py-2.5 hover:bg-bg-hover transition-colors"
          >
            {/* Score badge */}
            <div className={`w-10 h-10 rounded flex items-center justify-center text-sm font-bold tabular-nums border ${scoreBgColor(signal.score)}`}>
              {formatScore(signal.score)}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-accent">{signal.ticker}</span>
                <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${scoreBgColor(signal.score)}`}>
                  {signal.label}
                </span>
              </div>
              <p className="text-xs text-text-secondary truncate mt-0.5">
                {signal.headline}
              </p>
            </div>

            {/* Time */}
            <span className="text-[10px] text-text-muted flex-shrink-0">
              {formatRelativeTime(signal.generatedAt)}
            </span>
          </Link>
        ))}
        {signals.length === 0 && (
          <div className="px-4 py-8 text-center text-xs text-text-muted">
            No signals yet. Waiting for news ingestion...
          </div>
        )}
      </div>
    </div>
  )
}
