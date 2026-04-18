'use client'

import type { SectorHeat } from '@/lib/api'
import { scoreColor, formatScore } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'
import { LineChart, Line, ResponsiveContainer } from 'recharts'

interface Props {
  sectors: SectorHeat[]
}

function seededRandom(seed: number) {
  let s = seed >>> 0
  return () => {
    s = ((Math.imul(s, 1664525) + 1013904223) >>> 0)
    return s / 0x100000000
  }
}

function generateSparkline(slug: string, avgScore: number, direction: string): { v: number }[] {
  const isBullish = direction?.toLowerCase().includes('bull')
  const isBearish = direction?.toLowerCase().includes('bear')
  const trend = isBullish ? 1.5 : isBearish ? -1.5 : 0.3
  const slugSeed = slug.split('').reduce((a, c, i) => (a + c.charCodeAt(0) * (i + 1)) >>> 0, 1)
  const rand = seededRandom(slugSeed)
  const points: { v: number }[] = []
  let val = avgScore - trend * 3
  for (let i = 0; i < 7; i++) {
    val += trend + (rand() * 2 - 1) * 4
    points.push({ v: Math.max(5, Math.min(95, val)) })
  }
  return points
}

export function SectorHeatmap({ sectors }: Props) {
  if (!Array.isArray(sectors) || !sectors.length) {
    return (
      <div className="flex h-full items-center justify-center bg-bg-base">
        <span className="text-[10px] uppercase tracking-widest text-text-muted animate-pulse">
          Loading Sector Heat...
        </span>
      </div>
    )
  }

  const maxArticles = Math.max(...sectors.map(s => s.articleCount ?? s.signalCount ?? 0), 1)

  return (
    <div className="flex flex-col h-full bg-bg-base overflow-hidden">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-px bg-border-subtle flex-1 min-h-0 overflow-y-auto custom-scrollbar">
        {sectors.map(sector => {
          const score = sector.avgScore ?? sector.score ?? 50
          const inferredChange = Number((((score - 50) / 50) * 2).toFixed(2))
          const sectorChange = sector.realtimeChange != null ? Number(sector.realtimeChange) : inferredChange
          const isPositive = sectorChange >= 0
          // When realtimeChange is known, bias the sparkline to match actual direction
          const effectiveDirection = sector.realtimeChange != null
            ? (sector.realtimeChange > 0.5 ? 'bullish' : sector.realtimeChange < -0.5 ? 'bearish' : 'neutral')
            : sector.direction
          const sparkData = generateSparkline(sector.slug, score, effectiveDirection)
          const strokeColor = isPositive ? '#00e699' : '#ff4d4d'
          const topTicker = sector.topTicker

          return (
            <button
              key={sector.slug}
              onClick={() => dispatchOpenWindow('SECTOR', sector.sectorName ?? sector.name ?? '', { slug: sector.slug })}
              className="group relative p-2 bg-bg-card hover:bg-bg-elevated transition-colors flex flex-col justify-between min-h-[90px] text-left w-full"
            >
              <div 
                className="absolute inset-0 pointer-events-none opacity-[0.08]" 
                style={{ 
                  background: isPositive ? '#00e699' : '#ff4d4d' 
                }} 
              />
              
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold text-text-primary truncate leading-tight uppercase tracking-tight">
                    {sector.sectorName ?? sector.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className={`text-[9px] font-bold ${sectorChange >= 0 ? 'text-bullish' : 'text-bearish'}`}>
                      {sectorChange >= 0 ? '+' : ''}{sectorChange.toFixed(2)}%
                    </span>
                    <span className={`text-[10px] tabular-nums font-bold shrink-0 ml-1 ${scoreColor(score)}`}>
                      {formatScore(score)}
                    </span>
                  </div>
                </div>
                
                <div className="flex items-center gap-1.5 mt-0.5">
                  {topTicker && (
                    <span className="text-[8px] font-bold text-accent px-1 py-0.5 bg-accent/10 border border-accent/20">
                      {topTicker}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      dispatchOpenWindow('SECTOR', sector.sectorName ?? sector.name ?? '', {
                        slug: sector.slug,
                        mode: 'dynamic',
                      })
                    }}
                    className="text-[8px] font-bold text-bullish px-1 py-0.5 bg-bullish/10 border border-bullish/25 hover:bg-bullish/20"
                  >
                    DYNAMIC
                  </button>
                </div>
              </div>

              <div className="relative z-10">
                <div className="h-[20px] w-full mt-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={sparkData}>
                      <Line
                        type="monotone"
                        dataKey="v"
                        stroke={strokeColor}
                        strokeWidth={1.5}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex items-center justify-between text-[8px] text-text-muted mt-1 uppercase font-mono">
                  <span>{sector.direction}</span>
                  <span className="opacity-60">{sector.articleCount ?? sector.signalCount ?? 0} SIG</span>
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
