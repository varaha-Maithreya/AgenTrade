'use client'

import { useState } from 'react'

interface SectorPieProps {
  data: { sector: string; weight: number }[]
}

const COLORS = [
  '#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6',
  '#ec4899', '#06b6d4', '#84cc16',
]
const OTHER_COLOR = '#64748b'
const MAX_SLICES = 7

// Donut geometry inside a 100×100 viewBox: the ring (radius ± half stroke) must stay within 0–100.
const RADIUS = 38
const STROKE = 16
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const SLICE_GAP = 0.6

export function SectorPieChart({ data }: SectorPieProps) {
  const [active, setActive] = useState<string | null>(null)
  const valid = data.filter((item) => Number.isFinite(item.weight) && item.weight > 0)

  if (!valid.length) {
    return (
      <div className="py-4 text-center">
        <p className="text-xs text-text-muted">Add holdings to see sector breakdown</p>
      </div>
    )
  }

  const total = valid.reduce((sum, item) => sum + item.weight, 0)
  const sorted = [...valid].sort((a, b) => b.weight - a.weight)
  const head = sorted.slice(0, MAX_SLICES)
  const tailWeight = sorted.slice(MAX_SLICES).reduce((sum, item) => sum + item.weight, 0)
  const slices = [
    ...head.map((item, index) => ({ sector: item.sector, share: item.weight / total, color: COLORS[index % COLORS.length] })),
    ...(tailWeight > 0 ? [{ sector: 'Other', share: tailWeight / total, color: OTHER_COLOR }] : []),
  ]

  let offset = 0
  const arcs = slices.map((slice) => {
    const length = slice.share * CIRCUMFERENCE
    const arc = { ...slice, length: Math.max(length - (slices.length > 1 ? SLICE_GAP : 0), 0.1), offset }
    offset += length
    return arc
  })
  const focused = arcs.find((arc) => arc.sector === active) ?? null

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label="Sector allocation">
          <circle cx="50" cy="50" r={RADIUS} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={STROKE} />
          {arcs.map((arc) => (
            <circle
              key={arc.sector}
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              stroke={arc.color}
              strokeWidth={active === arc.sector ? STROKE + 3 : STROKE}
              strokeDasharray={`${arc.length} ${CIRCUMFERENCE}`}
              strokeDashoffset={-arc.offset}
              opacity={active && active !== arc.sector ? 0.35 : 1}
              className="cursor-pointer transition-all"
              onMouseEnter={() => setActive(arc.sector)}
              onMouseLeave={() => setActive(null)}
            >
              <title>{`${arc.sector}: ${(arc.share * 100).toFixed(1)}%`}</title>
            </circle>
          ))}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <span className="text-lg font-bold tabular-nums text-text-primary">
            {focused ? `${(focused.share * 100).toFixed(1)}%` : valid.length}
          </span>
          <span className="max-w-full truncate text-[10px] text-text-muted">{focused ? focused.sector : valid.length === 1 ? 'Sector' : 'Sectors'}</span>
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        {arcs.map((arc) => (
          <div
            key={arc.sector}
            className="flex items-center gap-2 text-xs"
            onMouseEnter={() => setActive(arc.sector)}
            onMouseLeave={() => setActive(null)}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: arc.color }} />
            <span className="min-w-0 truncate text-text-secondary" title={arc.sector}>{arc.sector}</span>
            <span className="ml-auto font-medium tabular-nums text-text-primary">{(arc.share * 100).toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}
