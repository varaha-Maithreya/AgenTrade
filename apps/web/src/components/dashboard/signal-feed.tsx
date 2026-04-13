import type { Signal } from '@/lib/api'
import { formatScore, scoreColor, formatRelativeTime } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'
import { clsx } from 'clsx'

interface Props {
  signals: Signal[]
}

export function SignalFeed({ signals }: Props) {
  return (
    <div className="flex flex-col h-full bg-bg-base overflow-hidden">
      <div className="divide-y divide-border-subtle overflow-y-auto custom-scrollbar flex-1">
        {signals.map(signal => (
          <button
            key={signal.id}
            onClick={() => dispatchOpenWindow('ANALYSIS', `Analysis: ${signal.ticker}`, { ticker: signal.ticker })}
            className="flex items-center gap-2.5 px-3 py-2 hover:bg-bg-elevated transition-colors border-l-2 border-transparent hover:border-accent w-full text-left"
          >
            {/* Score Indicator */}
            <div className={clsx(
              "w-8 h-8 shrink-0 flex flex-col items-center justify-center border tabular-nums",
              scoreColor(signal.score),
              "border-current/20 bg-current/5"
            )}>
              <span className="text-[10px] font-black leading-none">{formatScore(signal.score)}</span>
              <span className="text-[6px] font-bold opacity-70 mt-0.5 uppercase tracking-tighter">SCORE</span>
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black text-accent tracking-tighter">{signal.ticker}</span>
                <span className={clsx(
                  "text-[7px] font-bold px-1 py-0.5 uppercase tracking-tighter border",
                  scoreColor(signal.score),
                  "border-current/30"
                )}>
                  {signal.label}
                </span>
              </div>
              <p className="text-[9px] text-text-secondary truncate mt-0.5 leading-tight">
                {signal.headline}
              </p>
            </div>

            {/* Time */}
            <div className="text-right shrink-0">
              <div className="text-[8px] font-mono text-text-muted">
                {formatRelativeTime(signal.generatedAt)}
              </div>
              <div className="text-[7px] text-text-disabled uppercase tracking-tighter mt-0.5">
                SIGNAL-ID: {signal.id.slice(0, 4)}
              </div>
            </div>
          </button>
        ))}
        {signals.length === 0 && (
          <div className="p-8 text-center">
            <div className="text-[10px] font-mono text-text-muted uppercase tracking-widest animate-pulse">
              Listening for market events…
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
