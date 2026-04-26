'use client'

import type { SectorHeat } from '@/lib/api'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'

interface Props {
  sectors: SectorHeat[]
}

function ChangeBar({ value }: { value: number }) {
  const clamped = Math.min(Math.abs(value), 5) / 5 // 0-1, max 5%
  const isPos = value >= 0
  return (
    <div className="flex items-center gap-1 w-full">
      <div className="flex-1 h-1 bg-white/5 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${isPos ? 'bg-bullish' : 'bg-bearish'}`}
          style={{ width: `${clamped * 100}%` }}
        />
      </div>
    </div>
  )
}

function DirectionBadge({ direction, change }: { direction: string; change: number | null | undefined }) {
  const eff = change !== null && change !== undefined
    ? (change > 0.3 ? 'bullish' : change < -0.3 ? 'bearish' : 'neutral')
    : direction
  const colors: Record<string, string> = {
    bullish: 'text-bullish bg-bullish/10 border-bullish/30',
    bearish: 'text-bearish bg-bearish/10 border-bearish/30',
    neutral: 'text-text-muted bg-white/5 border-white/10',
  }
  return (
    <span className={`text-[7px] font-black uppercase tracking-widest px-1 py-0.5 border ${colors[eff] ?? colors.neutral}`}>
      {eff}
    </span>
  )
}

export function SectorHeatmap({ sectors }: Props) {
  if (!Array.isArray(sectors) || !sectors.length) {
    return (
      <div className="flex h-full items-center justify-center bg-bg-base">
        <span className="text-[10px] uppercase tracking-widest text-text-muted animate-pulse">
          Loading Sector Intelligence...
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-bg-base overflow-hidden">
      {/* Header bar */}
      <div className="shrink-0 px-3 py-1.5 border-b border-white/5 flex items-center justify-between bg-bg-header/50">
        <span className="text-[8px] font-black text-text-muted uppercase tracking-[0.2em]">Sector Heat — Live FMP Data</span>
        <span className="text-[8px] font-mono text-accent">{sectors.length} SECTORS</span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-px bg-border-subtle flex-1 min-h-0 overflow-y-auto custom-scrollbar">
        {sectors.map(sector => {
          const score = sector.avgScore ?? sector.score ?? 50
          const change = sector.realtimeChange ?? null
          const pe = sector.pe ?? null
          const isPositive = (change ?? 0) >= 0
          const hasLiveChange = change !== null

          return (
            <button
              key={sector.slug}
              onClick={() => dispatchOpenWindow('SECTOR', sector.sectorName ?? sector.name ?? '', { slug: sector.slug })}
              className="group relative p-3 bg-bg-card hover:bg-bg-elevated transition-colors flex flex-col gap-2 min-h-[100px] text-left w-full overflow-hidden"
            >
              {/* Subtle glow behind card */}
              <div
                className="absolute inset-0 pointer-events-none opacity-[0.06] transition-opacity group-hover:opacity-[0.12]"
                style={{ background: isPositive ? '#00e699' : '#ff4d4d' }}
              />

              {/* Top row: name + change % */}
              <div className="relative z-10 flex items-start justify-between gap-1">
                <span className="text-[10px] font-black text-text-primary uppercase tracking-tight leading-tight line-clamp-2 flex-1">
                  {sector.sectorName ?? sector.name}
                </span>
                <div className="flex flex-col items-end shrink-0">
                  {hasLiveChange ? (
                    <span className={`text-[11px] font-black tabular-nums ${isPositive ? 'text-bullish' : 'text-bearish'}`}>
                      {change! >= 0 ? '+' : ''}{change!.toFixed(2)}%
                    </span>
                  ) : (
                    <span className="text-[9px] font-mono text-text-disabled">---</span>
                  )}
                  {pe !== null && pe > 0 && (
                    <span className="text-[8px] font-mono text-text-muted">P/E {pe.toFixed(1)}</span>
                  )}
                </div>
              </div>

              {/* Change bar */}
              {hasLiveChange && (
                <div className="relative z-10">
                  <ChangeBar value={change!} />
                </div>
              )}

              {/* Bottom row: sentiment score + signals + direction */}
              <div className="relative z-10 flex items-center justify-between mt-auto">
                <div className="flex items-center gap-1.5">
                  <div className={`text-[9px] font-black tabular-nums px-1 py-0.5 ${
                    score >= 60 ? 'text-bullish bg-bullish/10' :
                    score <= 40 ? 'text-bearish bg-bearish/10' :
                    'text-text-muted bg-white/5'
                  }`}>
                    {score.toFixed(0)}
                  </div>
                  <span className="text-[8px] font-mono text-text-disabled">
                    {sector.signalCount ?? sector.articleCount ?? 0} SIG
                  </span>
                </div>
                <DirectionBadge direction={sector.direction} change={change} />
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
