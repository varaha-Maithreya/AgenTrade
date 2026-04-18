'use client'

import { useEffect, useState } from 'react'
import type { TechnicalAnalysis } from '@/lib/api'

interface Props {
  technical?: TechnicalAnalysis | null
}

// ── RSI Arc Gauge ──
function RSIGauge({ rsi }: { rsi: number }) {
  const [animRsi, setAnimRsi] = useState(0)

  useEffect(() => {
    let start = 0
    const target = Math.min(100, Math.max(0, rsi))
    const step = () => {
      start += (target - start) * 0.12
      setAnimRsi(start)
      if (Math.abs(start - target) > 0.5) requestAnimationFrame(step)
      else setAnimRsi(target)
    }
    const raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [rsi])

  // SVG arc: half-circle from left to right, center 80,80, r=60
  const cx = 80, cy = 80, r = 60
  const startAngle = Math.PI // 180° left
  const endAngle = 0         // 0° right
  const pct = animRsi / 100
  const angle = startAngle + (endAngle - startAngle) * pct // goes from π → 0
  const arcX = cx + r * Math.cos(Math.PI - pct * Math.PI)
  const arcY = cy - r * Math.sin(pct * Math.PI)

  const trackPath = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`
  const fillLen = Math.PI * r
  const dashOffset = fillLen * (1 - pct)

  const color = rsi < 30 ? '#ef4444' : rsi > 70 ? '#22c55e' : '#f59e0b'
  const label = rsi < 30 ? 'Oversold' : rsi > 70 ? 'Overbought' : 'Neutral'

  return (
    <div className="flex flex-col items-center">
      <p className="text-[10px] text-text-muted font-medium uppercase tracking-wide mb-1">RSI (14)</p>
      <svg width="160" height="95" viewBox="0 0 160 95">
        {/* Zone backgrounds */}
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx - r * 0.5} ${cy - r * 0.866}`}
          stroke="#ef444430" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path d={`M ${cx - r * 0.5} ${cy - r * 0.866} A ${r} ${r} 0 0 1 ${cx + r * 0.5} ${cy - r * 0.866}`}
          stroke="#f59e0b20" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path d={`M ${cx + r * 0.5} ${cy - r * 0.866} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          stroke="#22c55e30" strokeWidth="8" fill="none" strokeLinecap="round" />
        {/* Track */}
        <path d={trackPath} stroke="#252535" strokeWidth="8" fill="none" strokeLinecap="round" />
        {/* Animated fill */}
        <path
          d={trackPath}
          stroke={color}
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={fillLen}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 0.1s linear, stroke 0.3s' }}
        />
        {/* Needle dot */}
        <circle cx={arcX} cy={arcY} r={5} fill={color} style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
        {/* Zone labels */}
        <text x="12" y="90" fontSize="8" fill="#ef4444" opacity="0.6">30</text>
        <text x="76" y="18" fontSize="8" fill="#f59e0b" opacity="0.6" textAnchor="middle">50</text>
        <text x="136" y="90" fontSize="8" fill="#22c55e" opacity="0.6">70</text>
        {/* Center value */}
        <text x={cx} y={cy + 8} fontSize="22" fontWeight="700" fill={color} textAnchor="middle" fontFamily="monospace">
          {animRsi?.toFixed(0) ?? '0'}
        </text>
        <text x={cx} y={cy + 22} fontSize="9" fill={color} textAnchor="middle" opacity="0.8">
          {label}
        </text>
      </svg>
    </div>
  )
}

// ── MACD Histogram ──
function MACDHistogram({ macdHistogram, macdLine, macdSignal }: { macdHistogram: number; macdLine: number; macdSignal: number }) {
  // Simulate last 20 bars with slight noise for visual effect
  const [bars, setBars] = useState<number[]>([])

  useEffect(() => {
    // Build a plausible histogram series ending at macdHistogram
    const seed: number[] = []
    let v = macdHistogram * 0.3
    for (let i = 0; i < 20; i++) {
      v += (macdHistogram - v) * 0.15 + (Math.random() - 0.5) * Math.abs(macdHistogram) * 0.4
      seed.push(v)
    }
    seed[seed.length - 1] = macdHistogram
    setBars(seed)
  }, [macdHistogram])

  const histogramBars = Array.isArray(bars) ? bars : []
  const maxAbs = Math.max(...histogramBars.map(Math.abs), 0.001)
  const barCount = Math.max(histogramBars.length, 1)
  const h = 80, w = 180, barW = w / barCount - 1

  return (
    <div className="flex flex-col items-center">
      <p className="text-[10px] text-text-muted font-medium uppercase tracking-wide mb-1">MACD Histogram</p>
      <svg width={w} height={h + 20} viewBox={`0 0 ${w} ${h + 20}`}>
        {/* Zero line */}
        <line x1={0} y1={h / 2 + 10} x2={w} y2={h / 2 + 10} stroke="#252535" strokeWidth="1" />
        {histogramBars.map((b, i) => {
          const barH = Math.abs(b) / maxAbs * (h / 2 - 4)
          const positive = b >= 0
          const x = i * (barW + 1)
          const y = positive ? (h / 2 + 10 - barH) : (h / 2 + 10)
          return (
            <rect
              key={i}
              x={x}
              y={y}
              width={barW}
              height={barH}
              fill={positive ? '#22c55e' : '#ef4444'}
              opacity={i === histogramBars.length - 1 ? 1 : 0.5 + (i / histogramBars.length) * 0.5}
              rx="1"
            />
          )
        })}
        {/* Labels */}
        <text x={0} y={h + 18} fontSize="8" fill="#8888a0" fontFamily="monospace">
          Line: {macdLine?.toFixed(3) ?? '0.000'}
        </text>
        <text x={w} y={h + 18} fontSize="8" fill="#8888a0" fontFamily="monospace" textAnchor="end">
          Sig: {macdSignal?.toFixed(3) ?? '0.000'}
        </text>
      </svg>
    </div>
  )
}

// ── Bollinger Band Position ──
function BollingerBand({ upper, middle, lower, sma20 }: { upper: number; middle: number; lower: number; sma20: number }) {
  const [animPos, setAnimPos] = useState(0.5)

  useEffect(() => {
    const range = upper - lower
    const target = range > 0 ? (sma20 - lower) / range : 0.5
    let cur = 0.5
    const step = () => {
      cur += (target - cur) * 0.1
      setAnimPos(cur)
      if (Math.abs(cur - target) > 0.005) requestAnimationFrame(step)
      else setAnimPos(target)
    }
    requestAnimationFrame(step)
  }, [upper, lower, sma20])

  const w = 180, h = 48
  const pct = Math.min(1, Math.max(0, animPos))
  const dotX = pct * w
  const bandColor = pct > 0.85 ? '#ef4444' : pct < 0.15 ? '#22c55e' : '#3b82f6'

  return (
    <div className="flex flex-col items-center">
      <p className="text-[10px] text-text-muted font-medium uppercase tracking-wide mb-1">Bollinger Position</p>
      <svg width={w} height={h + 20} viewBox={`0 0 ${w} ${h + 20}`}>
        {/* Band fill */}
        <rect x={0} y={10} width={w} height={h - 20} fill="#3b82f610" rx="4" />
        {/* Upper/lower borders */}
        <line x1={0} y1={10} x2={w} y2={10} stroke="#3b82f640" strokeWidth="1" strokeDasharray="3 2" />
        <line x1={0} y1={h - 10} x2={w} y2={h - 10} stroke="#3b82f640" strokeWidth="1" strokeDasharray="3 2" />
        {/* Middle band */}
        <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="#3b82f620" strokeWidth="1" />
        {/* Danger zones */}
        <rect x={w * 0.85} y={10} width={w * 0.15} height={h - 20} fill="#ef444410" rx="0" />
        <rect x={0} y={10} width={w * 0.15} height={h - 20} fill="#22c55e10" rx="0" />
        {/* Price dot */}
        <circle
          cx={dotX}
          cy={h / 2}
          r={6}
          fill={bandColor}
          style={{ filter: `drop-shadow(0 0 5px ${bandColor})`, transition: 'cx 0.15s linear' }}
        />
        {/* Labels */}
        <text x={0} y={h + 18} fontSize="8" fill="#8888a0" fontFamily="monospace">${lower?.toFixed(2) ?? '0.00'}</text>
        <text x={w / 2} y={h + 18} fontSize="8" fill="#8888a0" fontFamily="monospace" textAnchor="middle">${middle?.toFixed(2) ?? '0.00'}</text>
        <text x={w} y={h + 18} fontSize="8" fill="#8888a0" fontFamily="monospace" textAnchor="end">${upper?.toFixed(2) ?? '0.00'}</text>
      </svg>
    </div>
  )
}

// ── Main Component ──
export function TechnicalChart({ technical }: Props) {
  if (!technical) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4">
        <div className="text-sm font-medium text-text-secondary">Technical Analysis - Visual</div>
        <div className="mt-2 text-xs text-text-muted">Technical data is not available for this ticker yet.</div>
      </div>
    )
  }

  const { rsi14, macdLine, macdSignal, macdHistogram, bollingerUpper, bollingerMiddle, bollingerLower, sma20, technicalScore, technicalLabel } = technical

  const scoreColor = technicalScore >= 65 ? '#22c55e' : technicalScore >= 45 ? '#f59e0b' : '#ef4444'

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-medium text-text-secondary">Technical Analysis — Visual</h2>
        <span className="text-xs font-mono" style={{ color: scoreColor }}>
          Score: {technicalScore} · {technicalLabel}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-6 items-start">
        <RSIGauge rsi={rsi14} />
        <MACDHistogram macdHistogram={macdHistogram} macdLine={macdLine} macdSignal={macdSignal} />
        <BollingerBand upper={bollingerUpper} middle={bollingerMiddle} lower={bollingerLower} sma20={sma20} />
      </div>
    </div>
  )
}
