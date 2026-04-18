import type { OverviewData } from '@/lib/api'
import { formatScore, scoreColor } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'

interface Props {
  data: OverviewData
}

import { clsx } from 'clsx'

export function MarketOverview({ data }: Props) {
  const score = data.globalSentimentScore ?? data.globalSentiment ?? 50
  const label = data.globalLabel ?? data.globalDirection ?? 'neutral'

  return (
    <div className="flex flex-col h-full bg-bg-base overflow-hidden">
      <div className="p-3 border-b border-border-subtle bg-bg-secondary/20">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-bold text-text-muted uppercase tracking-widest">Global Sentiment</span>
          <span className={clsx(
            "text-[9px] font-black px-1.5 py-0.5 border uppercase tracking-tighter",
            score >= 60 ? 'border-bullish/40 text-bullish bg-bullish/5' :
            score >= 40 ? 'border-caution/40 text-caution bg-caution/5' :
            'border-bearish/40 text-bearish bg-bearish/5'
          )}>
            {label}
          </span>
        </div>

        <div className="flex items-baseline gap-2">
          <div className={clsx("text-4xl font-black tabular-nums tracking-tighter", scoreColor(score))}>
            {formatScore(score)}
          </div>
          <div className="text-[10px] text-text-muted font-mono uppercase tracking-tighter">INDEX / 100.00</div>
        </div>

        {/* Score bar - Terminal style */}
        <div className="w-full h-1 bg-bg-tertiary mt-3 relative">
          <div
            className={clsx(
              "absolute inset-y-0 left-0 transition-all duration-700",
              score >= 60 ? 'bg-bullish' : score >= 40 ? 'bg-caution' : 'bg-bearish'
            )}
            style={{ width: `${score}%` }}
          />
          <div className="absolute inset-0 border border-white/5 pointer-events-none" />
        </div>
      </div>

      {/* Sector summary - High density grid */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-3">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          {(data.sectorHeatmap ?? []).map(sector => (
            <button key={sector.slug} onClick={() => dispatchOpenWindow('SECTOR', sector.sectorName ?? sector.name ?? '', { slug: sector.slug })} className="group flex flex-col text-left w-full">
              {(() => {
                const score = sector.avgScore ?? sector.score ?? 50
                const inferredChange = Number((((score - 50) / 50) * 2).toFixed(2))
                const sectorChange = sector.realtimeChange != null ? Number(sector.realtimeChange) : inferredChange
                return (
                  <>
                    <span className="text-[9px] font-bold text-text-muted truncate uppercase tracking-tight group-hover:text-accent transition-colors">
                      {sector.sectorName ?? sector.name}
                    </span>
                    <div className="flex items-center justify-between mt-0.5">
                      <span className={clsx("text-[11px] font-black tabular-nums", scoreColor(score))}>
                        {formatScore(score)}
                      </span>
                      <span className={clsx("text-[8px] font-mono", sectorChange >= 0 ? 'text-bullish' : 'text-bearish')}>
                        {sectorChange >= 0 ? '+' : ''}{sectorChange.toFixed(2)}%
                      </span>
                    </div>
                    <div className="w-full h-[1px] bg-border-subtle mt-1.5" />
                  </>
                )
              })()}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
