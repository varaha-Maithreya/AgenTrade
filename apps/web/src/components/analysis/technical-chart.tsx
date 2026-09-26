'use client'

import { useEffect, useMemo, useState } from 'react'
import type { PricePoint, TechnicalAnalysis } from '@/lib/api'
import { calculateMacd } from '@/lib/indicators'

interface Props {
  technical?: TechnicalAnalysis | null
  /** Daily bars used to draw the real MACD histogram. Without them only the latest values are shown. */
  history?: PricePoint[]
  /** Latest price, used for the Bollinger position. Falls back to the last close in `history`. */
  currentPrice?: number | null
}

const BULL = '#00e699'
const BEAR = '#ff4d4d'
const CAUTION = '#ffaa00'
const NEUTRAL = '#4f6ef7'
const MUTED = '#8888a0'

function finite(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Eases a displayed number toward its target. */
function useAnimatedNumber(target: number, speed = 0.15): number {
  const [value, setValue] = useState(target)
  useEffect(() => {
    let frame = 0
    let current = value
    const step = () => {
      current += (target - current) * speed
      if (Math.abs(target - current) < 0.01 * Math.max(1, Math.abs(target))) {
        setValue(target)
        return
      }
      setValue(current)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, speed])
  return value
}

function EmptyMetric({ title }: { title: string }) {
  return (
    <div className="flex flex-col items-center">
      <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-text-muted">{title}</p>
      <div className="flex h-[95px] items-center text-[11px] text-text-muted">Not available</div>
    </div>
  )
}

// ── RSI arc gauge ──

// Point on the gauge arc for an RSI value (0 = left end, 100 = right end).
function arcPoint(cx: number, cy: number, r: number, rsi: number) {
  const angle = Math.PI - (rsi / 100) * Math.PI
  return { x: cx + r * Math.cos(angle), y: cy - r * Math.sin(angle) }
}

function arcPath(cx: number, cy: number, r: number, from: number, to: number) {
  const start = arcPoint(cx, cy, r, from)
  const end = arcPoint(cx, cy, r, to)
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

function RSIGauge({ rsi }: { rsi: number }) {
  const target = Math.min(100, Math.max(0, rsi))
  const animated = useAnimatedNumber(target)
  const cx = 80
  const cy = 80
  const r = 58
  const needle = arcPoint(cx, cy, r, animated)
  const fillLength = Math.PI * r
  const color = target > 70 ? CAUTION : target < 30 ? BULL : NEUTRAL
  const label = target > 70 ? 'Overbought' : target < 30 ? 'Oversold' : 'Neutral'
  const tick = (value: number) => {
    const outer = arcPoint(cx, cy, r + 13, value)
    return <text key={value} x={outer.x} y={outer.y + 3} fontSize="8" fill={MUTED} textAnchor="middle">{value}</text>
  }

  return (
    <div className="flex flex-col items-center">
      <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-text-muted">RSI (14)</p>
      <svg width="160" height="100" viewBox="0 0 160 100" role="img" aria-label={`RSI ${target.toFixed(0)}, ${label}`}>
        {/* Zone ring, outside the value track so both stay visible */}
        <path d={arcPath(cx, cy, r + 7, 0, 30)} stroke={BULL} strokeOpacity="0.45" strokeWidth="2" fill="none" />
        <path d={arcPath(cx, cy, r + 7, 30, 70)} stroke={MUTED} strokeOpacity="0.35" strokeWidth="2" fill="none" />
        <path d={arcPath(cx, cy, r + 7, 70, 100)} stroke={CAUTION} strokeOpacity="0.55" strokeWidth="2" fill="none" />
        {[0, 30, 70, 100].map(tick)}
        <path d={arcPath(cx, cy, r, 0, 100)} stroke="#252535" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path
          d={arcPath(cx, cy, r, 0, 100)}
          stroke={color}
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={fillLength}
          strokeDashoffset={fillLength * (1 - animated / 100)}
        />
        <circle cx={needle.x} cy={needle.y} r={5} fill={color} />
        <text x={cx} y={cy - 4} fontSize="22" fontWeight="700" fill={color} textAnchor="middle" fontFamily="monospace">
          {animated.toFixed(0)}
        </text>
        <text x={cx} y={cy + 10} fontSize="9" fill={color} textAnchor="middle">{label}</text>
      </svg>
    </div>
  )
}

// ── MACD histogram ──

function MACDHistogram({ histogram, macdLine, macdSignal }: { histogram: number[]; macdLine: number | null; macdSignal: number | null }) {
  const width = 180
  const plotHeight = 80
  const top = 6
  const zeroY = top + plotHeight / 2
  const maxAbs = Math.max(...histogram.map(Math.abs), 1e-6)
  const slot = width / Math.max(histogram.length, 1)
  const barWidth = Math.max(1, slot - 1.5)

  return (
    <div className="flex flex-col items-center">
      <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-text-muted">
        MACD histogram{histogram.length > 1 ? ` · ${histogram.length}d` : ''}
      </p>
      <svg width={width} height={plotHeight + top + 18} viewBox={`0 0 ${width} ${plotHeight + top + 18}`} role="img" aria-label="MACD histogram">
        <line x1={0} y1={zeroY} x2={width} y2={zeroY} stroke="#3a3a50" strokeWidth="1" />
        {histogram.map((value, index) => {
          const barHeight = (Math.abs(value) / maxAbs) * (plotHeight / 2 - 2)
          const positive = value >= 0
          const isLast = index === histogram.length - 1
          return (
            <rect
              key={index}
              x={index * slot + (slot - barWidth) / 2}
              y={positive ? zeroY - barHeight : zeroY}
              width={barWidth}
              height={Math.max(barHeight, 0.5)}
              fill={positive ? BULL : BEAR}
              opacity={isLast ? 1 : 0.55}
            >
              <title>{value.toFixed(3)}</title>
            </rect>
          )
        })}
        <text x={0} y={plotHeight + top + 14} fontSize="8" fill={MUTED} fontFamily="monospace">
          Line {macdLine != null ? macdLine.toFixed(3) : '--'}
        </text>
        <text x={width} y={plotHeight + top + 14} fontSize="8" fill={MUTED} fontFamily="monospace" textAnchor="end">
          Signal {macdSignal != null ? macdSignal.toFixed(3) : '--'}
        </text>
      </svg>
    </div>
  )
}

// ── Bollinger band position ──

function BollingerBand({ upper, middle, lower, price }: { upper: number; middle: number; lower: number; price: number }) {
  const range = upper - lower
  const rawPosition = range > 0 ? (price - lower) / range : 0.5
  const animated = useAnimatedNumber(rawPosition)
  const width = 180
  const inset = 8
  const bandTop = 12
  const bandHeight = 28
  const clamped = Math.min(1, Math.max(0, animated))
  const dotX = inset + clamped * (width - inset * 2)
  const color = rawPosition > 0.85 ? CAUTION : rawPosition < 0.15 ? BULL : NEUTRAL
  const status = rawPosition > 1 ? 'Above upper band' : rawPosition < 0 ? 'Below lower band' : `${Math.round(rawPosition * 100)}% of band`

  return (
    <div className="flex flex-col items-center">
      <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-text-muted">Bollinger position</p>
      <svg width={width} height={bandTop + bandHeight + 34} viewBox={`0 0 ${width} ${bandTop + bandHeight + 34}`} role="img" aria-label={`Price at ${status}`}>
        <rect x={inset} y={bandTop} width={width - inset * 2} height={bandHeight} fill={NEUTRAL} fillOpacity="0.08" rx="4" />
        <rect x={inset} y={bandTop} width={(width - inset * 2) * 0.15} height={bandHeight} fill={BULL} fillOpacity="0.08" />
        <rect x={width - inset - (width - inset * 2) * 0.15} y={bandTop} width={(width - inset * 2) * 0.15} height={bandHeight} fill={CAUTION} fillOpacity="0.1" />
        <line x1={inset} y1={bandTop} x2={inset} y2={bandTop + bandHeight} stroke={NEUTRAL} strokeOpacity="0.5" />
        <line x1={width / 2} y1={bandTop} x2={width / 2} y2={bandTop + bandHeight} stroke={NEUTRAL} strokeOpacity="0.25" strokeDasharray="2 2" />
        <line x1={width - inset} y1={bandTop} x2={width - inset} y2={bandTop + bandHeight} stroke={NEUTRAL} strokeOpacity="0.5" />
        <circle cx={dotX} cy={bandTop + bandHeight / 2} r={6} fill={color} />
        <text x={inset} y={bandTop + bandHeight + 13} fontSize="8" fill={MUTED} fontFamily="monospace">${lower.toFixed(2)}</text>
        <text x={width / 2} y={bandTop + bandHeight + 13} fontSize="8" fill={MUTED} fontFamily="monospace" textAnchor="middle">${middle.toFixed(2)}</text>
        <text x={width - inset} y={bandTop + bandHeight + 13} fontSize="8" fill={MUTED} fontFamily="monospace" textAnchor="end">${upper.toFixed(2)}</text>
        <text x={width / 2} y={bandTop + bandHeight + 28} fontSize="9" fill={color} textAnchor="middle">{status}</text>
      </svg>
    </div>
  )
}

// ── Main component ──

export function TechnicalChart({ technical, history, currentPrice }: Props) {
  const recentHistogram = useMemo(() => {
    const closes = (history ?? [])
      .map((point) => finite(point.close) ?? finite(point.price))
      .filter((value): value is number => value != null && value > 0)
    if (closes.length < 40) return []
    return calculateMacd(closes).histogram.slice(-30).filter((value): value is number => value != null)
  }, [history])

  if (!technical) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4">
        <div className="text-sm font-medium text-text-secondary">Technical Analysis — Visual</div>
        <div className="mt-2 text-xs text-text-muted">Technical data is not available for this ticker yet.</div>
      </div>
    )
  }

  const rsi = finite(technical.rsi14 ?? technical.rsi)
  const macdLine = finite(technical.macdLine ?? technical.macd)
  const macdSignal = finite(technical.macdSignal)
  const macdHistogram = finite(technical.macdHistogram ?? technical.macdHist)
  const upper = finite(technical.bollingerUpper ?? technical.upperBand)
  const lower = finite(technical.bollingerLower ?? technical.lowerBand)
  const middle = finite(technical.bollingerMiddle ?? technical.sma20) ?? (upper != null && lower != null ? (upper + lower) / 2 : null)
  const lastClose = history?.length ? finite(history[history.length - 1].close) ?? finite(history[history.length - 1].price) : null
  const price = finite(currentPrice) ?? lastClose
  const histogram = recentHistogram.length > 0 ? recentHistogram : macdHistogram != null ? [macdHistogram] : []
  const score = finite(technical.technicalScore)
  const scoreColor = score == null ? MUTED : score >= 65 ? BULL : score >= 45 ? CAUTION : BEAR

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-medium text-text-secondary">Technical Analysis — Visual</h2>
        <span className="text-xs font-mono" style={{ color: scoreColor }}>
          Score: {score ?? '--'} · {technical.technicalLabel ?? '--'}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-6 items-start sm:grid-cols-3">
        {rsi != null ? <RSIGauge rsi={rsi} /> : <EmptyMetric title="RSI (14)" />}
        {histogram.length > 0 ? <MACDHistogram histogram={histogram} macdLine={macdLine} macdSignal={macdSignal} /> : <EmptyMetric title="MACD histogram" />}
        {upper != null && lower != null && middle != null && price != null
          ? <BollingerBand upper={upper} middle={middle} lower={lower} price={price} />
          : <EmptyMetric title="Bollinger position" />}
      </div>
    </div>
  )
}
