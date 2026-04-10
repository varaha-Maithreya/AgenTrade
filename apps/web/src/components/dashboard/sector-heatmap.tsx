'use client'

import type { SectorHeat } from '@/lib/api'
import Link from 'next/link'
import { scoreColor, formatScore } from '@/lib/utils'
import { LineChart, Line } from 'recharts'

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
  if (!sectors.length) return null

  const maxArticles = Math.max(...sectors.map(s => s.articleCount ?? s.signalCount ?? 0), 1)

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4">
      <h2 className="text-sm font-medium text-text-secondary mb-3">Sector Recommendations</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {sectors.map(sector => {
          const score = sector.avgScore ?? sector.score ?? 50
          const intensity = Math.max(0.3, (sector.articleCount ?? sector.signalCount ?? 0) / maxArticles)
          const isPositive = score >= 50
          const sparkData = generateSparkline(sector.slug, score, sector.direction)
          const strokeColor = isPositive ? '#22c55e' : '#ef4444'
          const topTicker = (sector as any).topTicker
          const topScore = (sector as any).topScore

          return (
            <Link
              key={sector.slug}
              href={`/sector/${sector.slug}`}
              className="group relative rounded-md p-3 border border-border-subtle hover:border-accent/30 transition-all flex flex-col justify-between min-h-[110px]"
              style={{
                background: isPositive
                  ? `rgba(34, 197, 94, ${intensity * 0.12})`
                  : `rgba(239, 68, 68, ${intensity * 0.12})`,
              }}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-text-primary truncate leading-tight">
                    {sector.sectorName ?? sector.name}
                  </span>
                  <span className={`text-[11px] tabular-nums font-bold shrink-0 ml-1 ${scoreColor(score)}`}>
                    {formatScore(score)}
                  </span>
                </div>
                
                {/* Recommendation badge */}
                {topTicker && (
                  <div className="mt-1 mb-2">
                    <span className="text-[9px] text-text-muted uppercase tracking-tighter">Top Pick:</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[10px] font-bold text-accent px-1.5 py-0.5 bg-accent/10 border border-accent/20 rounded">
                        {topTicker}
                      </span>
                      {topScore && (
                        <span className={`text-[9px] font-medium ${scoreColor(topScore)}`}>
                          {formatScore(topScore)}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="my-1">
                  <LineChart
                    width={60}
                    height={20}
                    data={sparkData}
                    margin={{ top: 2, right: 0, bottom: 2, left: 0 }}
                  >
                    <Line
                      type="monotone"
                      dataKey="v"
                      stroke={strokeColor}
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </div>
                <div className="flex items-center justify-between text-[9px] text-text-muted mt-1">
                  <span className="capitalize">{sector.direction}</span>
                  <span>{sector.articleCount ?? sector.signalCount ?? 0} signals</span>
                </div>
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
