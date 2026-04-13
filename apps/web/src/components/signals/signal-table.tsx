import type { Signal } from '@/lib/api'
import Link from 'next/link'
import { formatScore, scoreColor, scoreBgColor, formatRelativeTime, sentimentColor } from '@/lib/utils'

interface Props {
  signals: Signal[]
}

export function SignalTable({ signals }: Props) {
  return (
    <div className="bg-bg-card border border-border rounded-lg overflow-hidden">
      {/* Header */}
      <div className="grid grid-cols-12 gap-2 px-4 py-2.5 text-[10px] font-medium text-text-muted border-b border-border bg-bg-secondary">
        <div className="col-span-1">SCORE</div>
        <div className="col-span-1">TICKER</div>
        <div className="col-span-1">LABEL</div>
        <div className="col-span-4">HEADLINE</div>
        <div className="col-span-1 text-center">SENT</div>
        <div className="col-span-1 text-center">REL</div>
        <div className="col-span-1 text-center">TRUST</div>
        <div className="col-span-1 text-center">VEL</div>
        <div className="col-span-1 text-right">TIME</div>
      </div>

      {/* Rows */}
      <div className="divide-y divide-border-subtle">
        {signals.length === 0 && (
          <div className="px-4 py-10 text-center text-xs text-text-muted">
            No signals yet — signals are generated after NLP processes articles. Check back in a few minutes.
          </div>
        )}
        {signals.map(signal => {
          const eventType = signal.article?.eventType
          const hasEvent = eventType && eventType !== 'unknown'
          return (
          <Link
            key={signal.id}
            href={`/analysis/${signal.ticker}`}
            className={`grid grid-cols-12 gap-2 px-4 py-2 text-xs hover:bg-bg-hover transition-colors items-center ${
              hasEvent && signal.score >= 70 ? 'border-l-2 border-bearish' :
              hasEvent ? 'border-l-2 border-accent' : ''
            }`}
          >
            <div className={`col-span-1 font-bold tabular-nums ${scoreColor(signal.score)}`}>
              {formatScore(signal.score)}
            </div>
            <div className="col-span-1 font-bold text-accent">{signal.ticker}</div>
            <div className="col-span-1">
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${scoreBgColor(signal.score)}`}>
                {signal.label}
              </span>
            </div>
            <div className="col-span-4 flex items-center gap-1.5 min-w-0">
              {hasEvent && (
                <span className="text-[8px] font-bold px-1 py-0.5 bg-accent/20 text-accent rounded uppercase tracking-wide shrink-0 border border-accent/30">
                  {(eventType as string).replace(/_/g, ' ')}
                </span>
              )}
              <span className="text-text-secondary truncate">{signal.headline}</span>
            </div>
            <div className={`col-span-1 text-center tabular-nums ${sentimentColor(signal.sentiment ?? 0)}`}>
              {(signal.sentiment ?? 0) > 0 ? '+' : ''}{((signal.sentiment ?? 0) * 100).toFixed(0)}
            </div>
            <div className="col-span-1 text-center tabular-nums text-text-secondary">
              {((signal.relevance ?? 0) * 100).toFixed(0)}
            </div>
            <div className="col-span-1 text-center tabular-nums text-text-secondary">
              {((signal.sourceTrust ?? 0) * 100).toFixed(0)}
            </div>
            <div className="col-span-1 text-center tabular-nums text-text-secondary">
              {((signal.velocity ?? 0) * 100).toFixed(0)}
            </div>
            <div className="col-span-1 text-right text-text-muted">
              {formatRelativeTime(signal.generatedAt)}
            </div>
          </Link>
          )
        })}
      </div>
    </div>
  )
}
