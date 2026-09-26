'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { cn } from '@/lib/utils'
import { WidgetWindow } from '@/components/dashboard/WidgetWindow'
import { useWorkspace } from '@/lib/contexts/WorkspaceContext'
import { BacktestWindow } from '@/components/windows/BacktestWindow'
import { QuantDocs } from '@/components/windows/QuantDocs'
import {
  getPortfolioRisk,
  getGarchCompute,
  getTimesFMForecast,
  runQuantBacktest,
  fetchAPI,
  type RiskMetrics,
  type GarchResult,
  type KalmanResult,
  type TimesFMForecastResult,
} from '@/lib/api'
import {
  Activity,
  BarChart3,
  Binary,
  BookOpen,
  Cpu,
  Dices,
  History as HistoryIcon,
  Layers,
  LineChart,
  Loader2,
  PieChart,
  RefreshCcw,
  ShieldAlert,
  Target,
  TrendingUp,
  Waves,
  Zap,
} from 'lucide-react'

function StatRow({ label, value, color = 'text-text-primary' }: { label: string; value: string | number; color?: string }) {
  return (
    <div className="flex justify-between items-center py-1 border-b border-white/5 last:border-0">
      <span className="text-[9px] text-text-muted uppercase tracking-wider font-bold">{label}</span>
      <span className={cn('text-[10px] font-mono font-black tabular-nums', color)}>{value}</span>
    </div>
  )
}

function LoadingState({ message = 'SYNCHRONIZING...' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-2 p-4">
      <Loader2 className="w-4 h-4 text-accent animate-spin" />
      <span className="text-[8px] font-black text-text-muted uppercase tracking-[0.3em] animate-pulse">{message}</span>
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-2 p-4 text-center">
      <span className="text-[9px] font-black text-bearish uppercase tracking-wider leading-relaxed break-words max-w-full">
        {message || 'ANALYSIS_VECTOR_FAILURE'}
      </span>
    </div>
  )
}



type QuantDateRange = '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'

function hexToRgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  const int = Number.parseInt(full, 16)
  if (!Number.isFinite(int)) return `rgba(148,163,184,${alpha})`
  return `rgba(${(int >> 16) & 255},${(int >> 8) & 255},${int & 255},${alpha})`
}

/** Min/max price labels on the right edge so the mini charts have a readable scale. */
function MiniAxis({ min, max, width, top, bottom }: { min: number; max: number; width: number; top: number; bottom: number }) {
  return (
    <g fontSize="8" fill="#6b7280" fontFamily="monospace" textAnchor="end">
      <text x={width - 2} y={top + 3}>${max.toFixed(2)}</text>
      <text x={width - 2} y={bottom}>${min.toFixed(2)}</text>
    </g>
  )
}

function AnimatedOverlayChart({
  currentPrice,
  forecast,
  upper,
  lower,
  label,
  lineColor = '#4f6ef7',
}: {
  currentPrice: number
  forecast: number[]
  upper?: number[]
  lower?: number[]
  label: string
  lineColor?: string
}) {
  const cleanForecast = (forecast ?? []).filter((value) => Number.isFinite(value))
  if (!cleanForecast.length || !Number.isFinite(currentPrice) || currentPrice <= 0) return null

  const width = 320
  const height = 130
  const pad = 12
  const axisWidth = 46
  const plotRight = width - axisWidth
  const baseSeries = [currentPrice, ...cleanForecast]
  const bandSeries = (values?: number[]) =>
    values && values.length === cleanForecast.length && values.every((value) => Number.isFinite(value)) ? [currentPrice, ...values] : undefined
  const upperSeries = bandSeries(upper)
  const lowerSeries = bandSeries(lower)
  const allValues = [...baseSeries, ...(upperSeries ?? []), ...(lowerSeries ?? [])]
  const minValue = Math.min(...allValues)
  const maxValue = Math.max(...allValues)
  const span = Math.max(maxValue - minValue, currentPrice * 0.002)
  const scaledMin = minValue - span * 0.08
  const scaledMax = maxValue + span * 0.08
  const total = baseSeries.length
  const px = (index: number) => pad + (index * (plotRight - pad)) / Math.max(total - 1, 1)
  const py = (value: number) => height - pad - ((value - scaledMin) / (scaledMax - scaledMin)) * (height - pad * 2)
  const pathFrom = (values: number[]) => values.map((value, index) => `${index === 0 ? 'M' : 'L'} ${px(index).toFixed(2)} ${py(value).toFixed(2)}`).join(' ')
  const upperPath = upperSeries ? pathFrom(upperSeries) : ''
  const lowerPath = lowerSeries ? pathFrom(lowerSeries) : ''
  const bandPath = upperSeries && lowerSeries
    ? `${upperPath} ${lowerSeries.map((value, index) => ({ value, index })).reverse().map(({ value, index }) => `L ${px(index).toFixed(2)} ${py(value).toFixed(2)}`).join(' ')} Z`
    : ''
  const currentY = py(currentPrice)
  const endValue = baseSeries[baseSeries.length - 1]
  const endChange = ((endValue - currentPrice) / currentPrice) * 100

  return (
    <div className="bg-bg-base/60 border border-white/10 rounded p-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[8px] text-text-muted uppercase tracking-widest">{label}</span>
        <span className="text-[8px] font-mono text-text-secondary">
          ${currentPrice.toFixed(2)} → <span style={{ color: lineColor }}>${endValue.toFixed(2)}</span>{' '}
          <span className={endChange >= 0 ? 'text-bullish' : 'text-bearish'}>({endChange >= 0 ? '+' : ''}{endChange.toFixed(1)}%)</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-28" role="img" aria-label={label}>
        <line x1={pad} y1={currentY} x2={plotRight} y2={currentY} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" />
        {bandPath ? <path d={bandPath} fill={hexToRgba(lineColor, 0.12)} /> : null}
        {upperPath ? <path d={upperPath} fill="none" stroke={hexToRgba(lineColor, 0.5)} strokeDasharray="4 4" strokeWidth="1" /> : null}
        {lowerPath ? <path d={lowerPath} fill="none" stroke={hexToRgba(lineColor, 0.5)} strokeDasharray="4 4" strokeWidth="1" /> : null}
        <path d={pathFrom(baseSeries)} fill="none" stroke={lineColor} strokeWidth="2.25" strokeLinejoin="round" />
        <circle cx={px(0)} cy={currentY} r={2.5} fill="#e5e7eb" />
        <circle cx={px(total - 1)} cy={py(endValue)} r={2.5} fill={lineColor} />
        <MiniAxis min={scaledMin} max={scaledMax} width={width} top={pad} bottom={height - pad} />
        <text x={pad} y={height - 1} fontSize="8" fill="#6b7280" fontFamily="monospace">now</text>
        <text x={plotRight} y={height - 1} fontSize="8" fill="#6b7280" fontFamily="monospace" textAnchor="end">+{total - 1}</text>
      </svg>
    </div>
  )
}

function KalmanHistoryChart({ history }: { history: Array<{ date: string; actual: number; filtered: number }> }) {
  // Keep only rows where both values exist so the two lines stay index-aligned.
  const rows = (history ?? []).filter((row) => Number.isFinite(row.actual) && Number.isFinite(row.filtered))
  if (rows.length < 2) return null
  const width = 320
  const height = 100
  const pad = 10
  const axisWidth = 46
  const plotRight = width - axisWidth
  const allValues = rows.flatMap((row) => [row.actual, row.filtered])
  const minVal = Math.min(...allValues)
  const maxVal = Math.max(...allValues)
  const span = Math.max(maxVal - minVal, 1e-6)
  const px = (i: number) => pad + (i * (plotRight - pad)) / Math.max(rows.length - 1, 1)
  const py = (v: number) => height - pad - ((v - minVal) / span) * (height - pad * 2)
  const pathFor = (key: 'actual' | 'filtered') =>
    rows.map((row, i) => `${i === 0 ? 'M' : 'L'} ${px(i).toFixed(1)} ${py(row[key]).toFixed(1)}`).join(' ')
  const lastFiltered = rows[rows.length - 1].filtered
  const trendColor = lastFiltered > rows[0].filtered ? '#00e699' : '#ff4d4d'
  return (
    <div className="bg-bg-base/60 border border-white/10 rounded p-2">
      <div className="flex items-center justify-between mb-1">
        <span className="flex items-center gap-2 text-[8px] text-text-muted uppercase tracking-widest">
          Kalman Filter
          <span className="flex items-center gap-1 normal-case tracking-normal"><span className="inline-block h-px w-3 bg-white/40" />actual</span>
          <span className="flex items-center gap-1 normal-case tracking-normal"><span className="inline-block h-0.5 w-3" style={{ backgroundColor: trendColor }} />filtered</span>
        </span>
        <span className="text-[8px] font-mono text-text-secondary">${lastFiltered.toFixed(2)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-20" role="img" aria-label="Kalman filtered price versus actual">
        <path d={pathFor('actual')} fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
        <path d={pathFor('filtered')} fill="none" stroke={trendColor} strokeWidth="2" strokeLinejoin="round" />
        <MiniAxis min={minVal} max={maxVal} width={width} top={pad} bottom={height - pad} />
      </svg>
      <div className="flex justify-between text-[8px] font-mono text-text-muted" style={{ paddingRight: `${(axisWidth / width) * 100}%` }}>
        <span>{rows[0].date?.slice(0, 10)}</span>
        <span>{rows[rows.length - 1].date?.slice(0, 10)}</span>
      </div>
    </div>
  )
}

// ── Real Module Implementations ─────────────────────────────

function RiskModule() {
  const [data, setData] = useState<RiskMetrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getPortfolioRisk()
      .then(setData)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <LoadingState message="SOLVING RISK TENSOR..." />
  if (error) return <ErrorState message={error} />
  if (!data) return null

  return (
    <div className="p-3 space-y-4 font-mono">
      <div className="grid grid-cols-2 gap-2">
        <div className="p-2 bg-bg-base/50 border border-white/5">
          <p className="text-[8px] text-text-disabled uppercase mb-1">Risk Score</p>
          <p className={cn("text-xl font-black tracking-tighter", data.riskScore > 70 ? 'text-bearish' : 'text-bullish')}>
            {data.riskScore.toFixed(1)}
          </p>
        </div>
        <div className="p-2 bg-bg-base/50 border border-white/5">
          <p className="text-[8px] text-text-disabled uppercase mb-1">Status</p>
          <p className={cn("text-xs font-black uppercase tracking-widest mt-1.5", data.riskLevel === 'HIGH' ? 'text-bearish' : 'text-bullish')}>
            {data.riskLevel}
          </p>
        </div>
      </div>
      <div className="space-y-1">
        <StatRow label="Annualized Vol" value={`${((data.metrics?.annualizedVolatility || 0) * 100).toFixed(2)}%`} color="text-accent" />
        <StatRow label="Portfolio Sharpe" value={data.metrics?.sharpe?.toFixed(3) || '0.000'} />
        <StatRow label="95% Value-at-Risk" value={`${(data.metrics?.var95 || 0).toFixed(2)}%`} color="text-bearish" />
        <StatRow label="Max Drawdown" value={`${(data.metrics?.maxDrawdown || 0).toFixed(2)}%`} color="text-bearish" />
      </div>
    </div>
  )
}

function GarchModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<GarchResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'SPY')
  const [params, setParams] = useState({
    dateRange: '3M' as QuantDateRange,
    rangeMode: 'chart' as 'chart' | 'custom',
    lookbackDays: 120,
    omega: 0.000002,
    alpha: 0.1,
    beta: 0.85,
  })
  const [applied, setApplied] = useState<{
    ticker: string
    dateRange: QuantDateRange
    rangeMode: 'chart' | 'custom'
    lookbackDays: number
    omega: number
    alpha: number
    beta: number
  } | null>(null)

  const run = async () => {
    const normalizedTicker = symbol.toUpperCase().trim()
    if (!normalizedTicker) {
      setError('Ticker is required')
      return
    }

    setLoading(true)
    setError(null)
    try {
      const constrainedBeta = Math.min(params.beta, Math.max(0.5, 0.995 - params.alpha))
      const res = await getGarchCompute(normalizedTicker, {
        dateRange: params.dateRange,
        lookbackDays: params.rangeMode === 'custom' ? params.lookbackDays : undefined,
        omega: params.omega,
        alpha: params.alpha,
        beta: constrainedBeta,
      })
      setData(res)
      setApplied({
        ticker: normalizedTicker,
        dateRange: params.dateRange,
        rangeMode: params.rangeMode,
        lookbackDays: params.lookbackDays,
        omega: params.omega,
        alpha: params.alpha,
        beta: constrainedBeta,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'GARCH request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 h-full flex flex-col gap-3 font-mono">
      <div className="flex gap-1">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} placeholder="TICKER" />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Compute</button>
      </div>

      <div className="flex gap-1 flex-wrap">
        {(['1D', '5D', '1M', '3M', '6M', '1Y', 'ALL'] as const).map((range) => (
          <button
            key={range}
            onClick={() => setParams((current) => ({ ...current, dateRange: range }))}
            className={cn('px-2 py-1 text-[8px] font-bold uppercase', params.dateRange === range ? 'bg-accent text-bg-base' : 'bg-bg-base border border-white/10')}
          >
            {range}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setParams((current) => ({ ...current, rangeMode: 'chart' }))}
          className={cn('rounded-full border px-3 py-1 text-[9px] font-semibold uppercase tracking-[0.18em]', params.rangeMode === 'chart' ? 'border-accent bg-accent/15 text-accent' : 'border-white/10 text-text-muted')}
        >
          Chart range
        </button>
        <button
          type="button"
          onClick={() => setParams((current) => ({ ...current, rangeMode: 'custom' }))}
          className={cn('rounded-full border px-3 py-1 text-[9px] font-semibold uppercase tracking-[0.18em]', params.rangeMode === 'custom' ? 'border-accent bg-accent/15 text-accent' : 'border-white/10 text-text-muted')}
        >
          Custom bars
        </button>
      </div>

      {params.rangeMode === 'custom' ? (
        <div>
          <div className="mb-1 flex items-center justify-between text-[8px] uppercase tracking-[0.2em] text-text-muted">
            <span>Lookback bars</span>
            <span className="font-mono text-white">{params.lookbackDays}</span>
          </div>
          <input type="range" min="60" max="365" step="5" value={params.lookbackDays} onChange={(e) => setParams((current) => ({ ...current, lookbackDays: Number(e.target.value) }))} className="w-full accent-[#e879f9]" />
        </div>
      ) : null}

      <div>
        <div className="mb-1 flex items-center justify-between text-[8px] uppercase tracking-[0.2em] text-text-muted">
          <span>Omega</span>
          <span className="font-mono text-white">{params.omega.toFixed(6)}</span>
        </div>
        <input type="range" min="0.000001" max="0.00005" step="0.000001" value={params.omega} onChange={(e) => setParams((current) => ({ ...current, omega: Number(e.target.value) }))} className="w-full accent-[#e879f9]" />
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[8px] uppercase tracking-[0.2em] text-text-muted">
          <span>Alpha</span>
          <span className="font-mono text-white">{params.alpha.toFixed(2)}</span>
        </div>
        <input type="range" min="0.05" max="0.4" step="0.01" value={params.alpha} onChange={(e) => setParams((current) => ({ ...current, alpha: Number(e.target.value) }))} className="w-full accent-[#e879f9]" />
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[8px] uppercase tracking-[0.2em] text-text-muted">
          <span>Beta</span>
          <span className="font-mono text-white">{params.beta.toFixed(2)}</span>
        </div>
        <input type="range" min="0.5" max="0.98" step="0.01" value={params.beta} onChange={(e) => setParams((current) => ({ ...current, beta: Number(e.target.value) }))} className="w-full accent-[#e879f9]" />
      </div>

      {loading ? <LoadingState message="RECURSIVE VARIANCE..." /> : error ? <ErrorState message={error} /> : data && applied ? (
        <div className="space-y-3 animate-in fade-in duration-300">
          <StatRow label="Annualized Vol" value={`${((data.annualizedVol || 0) * 100).toFixed(1)}%`} color="text-accent" />
          <StatRow label="Long Run Vol" value={`${((data.longRunVol || 0) * 100).toFixed(1)}%`} />
          <StatRow label="Regime" value={data.regime} color={data.regime === 'HIGH' ? 'text-bearish' : 'text-bullish'} />
          <StatRow label="1D Forecast" value={`${((data.forecastNextDay || 0) * 100).toFixed(2)}%`} />
          <div className="text-[8px] text-text-muted">
            Window {data.computationRange?.startDate ?? '--'} to {data.computationRange?.endDate ?? '--'} | α {applied.alpha.toFixed(2)} β {applied.beta.toFixed(2)}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function KalmanModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<KalmanResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'SPY')
  const [dateRange, setDateRange] = useState<QuantDateRange>('1M')
  const [processNoise, setProcessNoise] = useState(0.05)
  const [measurementNoise, setMeasurementNoise] = useState(2.0)
  const [applied, setApplied] = useState<{
    ticker: string
    dateRange: QuantDateRange
    processNoise: number
    measurementNoise: number
  } | null>(null)

  const run = async () => {
    const normalizedTicker = symbol.toUpperCase().trim()
    if (!normalizedTicker) {
      setError('Ticker is required')
      return
    }

    setLoading(true)
    setError(null)
    try {
      const res = await fetchAPI<KalmanResult>('/quant/kalman/compute', {
        method: 'POST',
        body: JSON.stringify({
          ticker: normalizedTicker,
          dateRange,
          processNoise,
          measurementNoise,
        }),
      })
      setData(res)
      setApplied({ ticker: normalizedTicker, dateRange, processNoise, measurementNoise })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kalman request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono space-y-3">
      {/* Ticker + Compute button */}
      <div className="flex gap-1">
        <input
          className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none"
          value={symbol}
          onChange={e => setTicker(e.target.value)}
          placeholder="TICKER"
        />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">
          Filter
        </button>
      </div>

      {/* Date range selector */}
      <div className="flex gap-1 flex-wrap">
        {(['1D', '5D', '1M', '3M', '6M', '1Y', 'ALL'] as const).map((range) => (
          <button
            key={range}
            onClick={() => setDateRange(range)}
            className={cn(
              'px-2 py-1 text-[8px] font-bold uppercase',
              dateRange === range
                ? 'bg-accent text-bg-base'
                : 'bg-bg-base border border-white/10'
            )}
          >
            {range}
          </button>
        ))}
      </div>

      {/* Parameter sliders */}
      <div className="space-y-2">
        <div>
          <div className="flex justify-between mb-1">
            <span className="text-[8px] text-text-muted uppercase">Process Noise (q)</span>
            <span className="text-[8px] font-mono text-text-primary">{processNoise.toFixed(3)}</span>
          </div>
          <input
            type="range"
            min="0.01"
            max="1.0"
            step="0.01"
            value={processNoise}
            onChange={e => setProcessNoise(parseFloat(e.target.value))}
            className="w-full"
          />
        </div>
        <div>
          <div className="flex justify-between mb-1">
            <span className="text-[8px] text-text-muted uppercase">Measurement Noise (r)</span>
            <span className="text-[8px] font-mono text-text-primary">{measurementNoise.toFixed(3)}</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="10.0"
            step="0.1"
            value={measurementNoise}
            onChange={e => setMeasurementNoise(parseFloat(e.target.value))}
            className="w-full"
          />
        </div>
      </div>

      {loading ? (
        <LoadingState message="FILTERING..." />
      ) : error ? (
        <ErrorState message={error} />
      ) : data && applied ? (
        <div className="space-y-2 flex-1 overflow-y-auto">
          <KalmanHistoryChart history={data.history ?? []} />
          <StatRow
            label="Filtered Price"
            value={`$${(data.filteredPrice || 0).toFixed(2)}`}
            color="text-bullish"
          />
          <StatRow
            label="Trend"
            value={data.trend}
            color={data.trend === 'BULLISH' ? 'text-bullish' : 'text-bearish'}
          />
          <StatRow label="Velocity" value={(data.velocity || 0).toFixed(4)} />
          <StatRow label="SNR Ratio" value={(data.signalToNoise || 0).toFixed(2)} />
          <div className="text-[8px] text-text-muted mt-2">
            <p>Parameters: q={applied.processNoise.toFixed(3)}, r={applied.measurementNoise.toFixed(3)}</p>
            <p>Window: {data.computationRange?.startDate ?? '--'} to {data.computationRange?.endDate ?? '--'}</p>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function TimesFMModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<TimesFMForecastResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'NVDA')
  const [horizon, setHorizon] = useState(20)
  const [applied, setApplied] = useState<{ ticker: string; horizon: number } | null>(null)

  const run = async () => {
    const normalizedTicker = symbol.toUpperCase().trim()
    if (!normalizedTicker) {
      setError('Ticker is required')
      return
    }

    setLoading(true)
    setError(null)
    try {
      const payload = await getTimesFMForecast(normalizedTicker, horizon)
      setData(payload)
      setApplied({ ticker: normalizedTicker, horizon })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'TimesFM request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 h-full flex flex-col gap-3 font-mono">
      <div className="flex gap-1">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Infer</button>
      </div>
      <label className="flex flex-col gap-1 text-[8px] uppercase tracking-widest text-text-muted">
        Horizon
        <input
          className="bg-bg-primary border border-white/10 px-2 py-1 text-[10px] outline-none"
          type="number"
          min={5}
          max={64}
          value={horizon}
          onChange={(e) => setHorizon(Math.max(5, Math.min(64, Number(e.target.value) || 20)))}
        />
      </label>
      {loading ? <LoadingState message="MODEL INFERENCE..." /> : error ? <ErrorState message={error} /> : data && applied ? (
        <div className="space-y-3">
          <AnimatedOverlayChart
            currentPrice={data.current_price ?? data.currentPrice ?? data.lastPrice ?? 0}
            forecast={(data.forecast ?? []).map((f: { step: number; price: number }) => f.price)}
            label={`TimesFM +${applied.horizon}D`}
            lineColor="#a78bfa"
          />
          <StatRow label="Confidence" value={`${((data.metrics?.institutional_confidence || 0) * 100).toFixed(0)}%`} color="text-bullish" />
          <StatRow label="Model" value={data.model ?? 'unknown'} color={data.isFallback ? 'text-[#fbbf24]' : 'text-accent'} />
          {data.warning ? <div className="rounded border border-[#fbbf24]/30 bg-[#fbbf24]/10 px-2 py-2 text-[9px] text-[#fcd34d]">{data.warning}</div> : null}
          <div className="p-2 bg-bg-base border border-white/5 rounded text-[9px] text-text-muted h-32 overflow-y-auto">
            {data.forecast?.slice(0, 10).map((f) => (
              <div key={f.step} className="flex justify-between py-1 border-b border-white/5">
                <span>DAY {f.step}</span>
                <span className="font-bold text-text-primary">${f.price}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function MonteCarloModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'AAPL')
  const [params, setParams] = useState({ days: 30, numSimulations: 5000 })
  const [applied, setApplied] = useState<{ ticker: string; days: number; numSimulations: number } | null>(null)

  const run = async () => {
    const normalizedTicker = symbol.toUpperCase().trim()
    if (!normalizedTicker) {
      setError('Ticker is required')
      return
    }

    setLoading(true)
    setError(null)
    try {
      const payload = await fetchAPI<any>('/quant/montecarlo/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: normalizedTicker, days: params.days, numSimulations: params.numSimulations }),
      })
      setData(payload)
      setApplied({ ticker: normalizedTicker, days: params.days, numSimulations: params.numSimulations })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Monte Carlo request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 h-full flex flex-col gap-3 font-mono">
      <div className="flex gap-1">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Simulate</button>
      </div>
      <div className="grid grid-cols-2 gap-1">
        <label className="flex flex-col gap-1 text-[8px] uppercase tracking-widest text-text-muted">
          Days
          <input
            className="bg-bg-primary border border-white/10 px-2 py-1 text-[10px] outline-none"
            type="number"
            min={5}
            max={90}
            value={params.days}
            onChange={(e) => setParams((current) => ({ ...current, days: Math.max(5, Math.min(90, Number(e.target.value) || 30)) }))}
          />
        </label>
        <label className="flex flex-col gap-1 text-[8px] uppercase tracking-widest text-text-muted">
          Paths
          <input
            className="bg-bg-primary border border-white/10 px-2 py-1 text-[10px] outline-none"
            type="number"
            min={500}
            max={20000}
            step={500}
            value={params.numSimulations}
            onChange={(e) => setParams((current) => ({ ...current, numSimulations: Math.max(500, Math.min(20000, Number(e.target.value) || 5000)) }))}
          />
        </label>
      </div>
      {loading ? <LoadingState message={`GENERATING ${Math.round(params.numSimulations / 1000)}K PATHS...`} /> : error ? <ErrorState message={error} /> : data && applied ? (
        <div className="space-y-2">
          <AnimatedOverlayChart
            currentPrice={data.currentPrice ?? 0}
            forecast={(data.confidenceBands ?? []).slice(1).map((b: { p50: number }) => (data.currentPrice ?? 0) * (1 + b.p50))}
            upper={(data.confidenceBands ?? []).slice(1).map((b: { p90: number }) => (data.currentPrice ?? 0) * (1 + b.p90))}
            lower={(data.confidenceBands ?? []).slice(1).map((b: { p10: number }) => (data.currentPrice ?? 0) * (1 + b.p10))}
            label={`MC P${applied.days}D (${applied.numSimulations.toLocaleString()} paths)`}
            lineColor="#38bdf8"
          />
          <StatRow label="Median Price" value={`$${(data.endPricePercentiles?.p50 || 0).toFixed(2)}`} />
          <StatRow
            label="Exp End Price"
            value={`$${(data.expectedEndPrice || data.endPricePercentiles?.p50 || 0).toFixed(2)}`}
            color="text-bullish"
          />
          <StatRow
            label="Upside (P90 vs Spot)"
            value={`${(((data.endPricePercentiles?.p90 || 0) - (data.currentPrice || 0)) / Math.max(data.currentPrice || 1, 1) * 100).toFixed(2)}%`}
            color="text-accent"
          />
          <StatRow label="Worst Case (P5)" value={`$${(data.endPricePercentiles?.p5 || 0).toFixed(2)}`} color="text-bearish" />
        </div>
      ) : null}
    </div>
  )
}

function BacktestModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({ ticker: ticker || 'AAPL', strategy: 'ma_cross' })

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await runQuantBacktest({
        ticker: form.ticker,
        strategy: form.strategy as 'signal_follow' | 'ma_cross' | 'rsi_reversion',
        startDate: '2024-01-01',
        endDate: '2024-12-31',
        initialCapital: 100000,
      })
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Backtest request failed')
      setData(null)
    } finally { setLoading(false) }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <div className="grid grid-cols-2 gap-1 mb-3">
        <input className="bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={form.ticker} onChange={e => setForm({...form, ticker: e.target.value})} />
        <select className="bg-bg-primary border border-white/10 px-1 py-1 text-[9px] uppercase outline-none" value={form.strategy} onChange={e => setForm({...form, strategy: e.target.value})}>
          <option value="ma_cross">MA Cross</option>
          <option value="rsi_reversion">RSI Rev</option>
          <option value="signal_follow">Signal Follow</option>
        </select>
      </div>
      <button onClick={run} className="w-full bg-accent py-1 text-[9px] font-black uppercase mb-3">Execute Strategy</button>
      {loading ? <LoadingState message="RUNNING SIMULATION..." /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-2">
          <StatRow label="Total Return" value={`${(data.totalReturn || 0).toFixed(2)}%`} color={data.totalReturn > 0 ? 'text-bullish' : 'text-bearish'} />
          <StatRow label="Win Rate" value={`${(data.winRate || 0).toFixed(1)}%`} />
          <StatRow label="Sharpe Ratio" value={data.sharpeRatio?.toFixed(2) || 'N/A'} />
          <StatRow label="Profit Factor" value={data.profitFactor?.toFixed(2) || 'N/A'} />
        </div>
      )}
    </div>
  )
}

function FactorModule() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchAPI<any>('/quant/factors/exposure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickers: ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL'] }),
      })
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Factor exposure request failed')
      setData(null)
    } finally { setLoading(false) }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <button onClick={run} className="w-full bg-accent py-1 text-[9px] font-black uppercase mb-3">Analyze Portfolio Style</button>
      {loading ? <LoadingState message="DECOMPOSING FACTORS..." /> : error ? <ErrorState message={error} /> : data && data.portfolioExposures && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          {Object.entries(data.portfolioExposures).map(([f, v]: any) => (
            <StatRow key={f} label={f} value={v.toFixed(2)} color={v > 0 ? 'text-accent' : 'text-text-muted'} />
          ))}
        </div>
      )}
    </div>
  )
}

function MVOModule() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchAPI<any>('/quant/optimize/mvo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickers: ['AAPL', 'MSFT', 'NVDA', 'AMZN'], targetReturn: 0.15 }),
      })
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'MVO request failed')
      setData(null)
    } finally { setLoading(false) }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <button onClick={run} className="w-full bg-accent py-1 text-[9px] font-black uppercase mb-3">Optimize Weights</button>
      {loading ? <LoadingState message="OPTIMIZING FRONTIER..." /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-2">
          <StatRow label="Exp Return" value={`${((data.expectedReturn || 0) * 100).toFixed(1)}%`} />
          <StatRow label="Exp Vol" value={`${((data.expectedVolatility || 0) * 100).toFixed(1)}%`} />
          <div className="pt-2 border-t border-white/5 mt-2">
            {data.weights && Object.entries(data.weights).map(([t, w]: any) => (
              <StatRow key={t} label={t} value={`${(w * 100).toFixed(1)}%`} color="text-bullish" />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function OptionsModule() {
  const [form, setForm] = useState({
    spot: 100,
    strike: 105,
    vol: 0.3,
    days: 30,
    riskFreeRate: 0.05,
    optionType: 'call' as 'call' | 'put',
  })
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchAPI<any>('/quant/options/bs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spot: form.spot,
          strike: form.strike,
          volatility: form.vol,
          daysToExpiry: form.days,
          timeToExpiry: form.days / 365,
          riskFreeRate: form.riskFreeRate,
          optionType: form.optionType,
        }),
      })
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Options pricing request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <div className="grid grid-cols-2 gap-1 mb-2">
        <input className="bg-bg-primary border border-white/10 px-2 py-1 text-[9px]" value={form.spot} onChange={e => setForm({...form, spot: Number(e.target.value)})} placeholder="SPOT" />
        <input className="bg-bg-primary border border-white/10 px-2 py-1 text-[9px]" value={form.strike} onChange={e => setForm({...form, strike: Number(e.target.value)})} placeholder="STRIKE" />
        <input className="bg-bg-primary border border-white/10 px-2 py-1 text-[9px]" value={form.vol} onChange={e => setForm({...form, vol: Number(e.target.value)})} placeholder="VOL (0.30)" />
        <input className="bg-bg-primary border border-white/10 px-2 py-1 text-[9px]" value={form.days} onChange={e => setForm({...form, days: Number(e.target.value)})} placeholder="DAYS" />
        <input className="bg-bg-primary border border-white/10 px-2 py-1 text-[9px]" value={form.riskFreeRate} onChange={e => setForm({...form, riskFreeRate: Number(e.target.value)})} placeholder="RF (0.05)" />
        <select className="bg-bg-primary border border-white/10 px-2 py-1 text-[9px] uppercase outline-none" value={form.optionType} onChange={e => setForm({ ...form, optionType: e.target.value as 'call' | 'put' })}>
          <option value="call">CALL</option>
          <option value="put">PUT</option>
        </select>
      </div>
      <button onClick={run} disabled={loading} className="w-full bg-accent py-1 text-[9px] font-black uppercase mb-3 disabled:opacity-50">
        {loading ? 'Pricing...' : `Price ${form.optionType.toUpperCase()}`}
      </button>
      {loading ? <LoadingState message="SOLVING BLACK-SCHOLES..." /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-1">
          <StatRow label="Price" value={`$${(data.price || 0).toFixed(2)}`} color="text-bullish" />
          <StatRow label="Delta" value={data.greeks?.delta?.toFixed(3) || 0} />
          <StatRow label="Gamma" value={data.greeks?.gamma?.toFixed(4) || 0} />
          <StatRow label="Theta" value={data.greeks?.theta?.toFixed(3) || 0} />
          <StatRow label="Vega" value={data.greeks?.vega?.toFixed(3) || 0} />
          <StatRow label="Rho" value={data.greeks?.rho?.toFixed(3) || 0} />
          <div className="pt-2 mt-2 border-t border-white/10">
            <StatRow label="Assumption: Type" value={form.optionType.toUpperCase()} />
            <StatRow label="Assumption: Spot" value={form.spot.toFixed(2)} />
            <StatRow label="Assumption: Strike" value={form.strike.toFixed(2)} />
            <StatRow label="Assumption: Vol" value={`${(form.vol * 100).toFixed(2)}%`} />
            <StatRow label="Assumption: Tenor" value={`${form.days}d (${(form.days / 365).toFixed(3)}y)`} />
            <StatRow label="Assumption: RF" value={`${(form.riskFreeRate * 100).toFixed(2)}%`} />
          </div>
        </div>
      )}
    </div>
  )
}

function CorrelationModule() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchAPI<any>('/quant/correlation?tickers=AAPL,MSFT,NVDA,AMZN,META,TSLA')
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Correlation request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <button onClick={run} className="w-full bg-accent py-1 text-[9px] font-black uppercase mb-3">Map Dependencies</button>
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : data && data.matrix && (
        <div className="grid grid-cols-6 gap-0.5">
          {data.matrix.map((row: any, i: number) => row.map((val: number, j: number) => (
            <div key={`${i}-${j}`} className="aspect-square flex items-center justify-center text-[7px]" style={{ backgroundColor: `rgba(79,110,247, ${Math.abs(val)})` }}>
              {val.toFixed(1)}
            </div>
          )))}
        </div>
      )}
    </div>
  )
}

function RegimeModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'SPY')

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchAPI<any>(`/quant/regime?ticker=${symbol.toUpperCase()}`)
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Regime detection failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 font-mono">
      <div className="flex gap-1 mb-3">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Clust</button>
      </div>
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-2 text-center">
          <div className="p-2 bg-accent/10 border border-accent/30 rounded text-[10px] font-black text-accent uppercase tracking-widest">
            {data.regime} REGIME
          </div>
          <p className="text-[9px] text-text-secondary leading-relaxed italic px-2">{data.description}</p>
        </div>
      )}
    </div>
  )
}

function RegressionModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'AAPL')
  const [params, setParams] = useState({ lookbackDays: 120, forecastDays: 20, confidenceLevel: 95 })
  const [applied, setApplied] = useState<{ ticker: string; lookbackDays: number; forecastDays: number; confidenceLevel: number } | null>(null)

  const run = async () => {
    const normalizedTicker = symbol.toUpperCase().trim()
    if (!normalizedTicker) {
      setError('Ticker is required')
      return
    }

    setLoading(true)
    setError(null)
    try {
      const payload = await fetchAPI<any>('/quant/regression/forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticker: normalizedTicker,
          lookbackDays: params.lookbackDays,
          forecastDays: params.forecastDays,
          confidenceLevel: params.confidenceLevel,
        }),
      })
      setData(payload)
      setApplied({
        ticker: normalizedTicker,
        lookbackDays: params.lookbackDays,
        forecastDays: params.forecastDays,
        confidenceLevel: params.confidenceLevel,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Regression forecast failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 font-mono">
      <div className="flex gap-1 mb-3">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Forecast</button>
      </div>
      <div className="grid grid-cols-3 gap-1 mb-3">
        <label className="flex flex-col gap-1 text-[8px] uppercase tracking-widest text-text-muted">
          Range
          <input
            className="bg-bg-primary border border-white/10 px-2 py-1 text-[10px] outline-none"
            type="number"
            min={20}
            max={365}
            value={params.lookbackDays}
            onChange={(e) => setParams((p) => ({ ...p, lookbackDays: Math.max(20, Math.min(365, Number(e.target.value) || 120)) }))}
          />
        </label>
        <label className="flex flex-col gap-1 text-[8px] uppercase tracking-widest text-text-muted">
          Horizon
          <input
            className="bg-bg-primary border border-white/10 px-2 py-1 text-[10px] outline-none"
            type="number"
            min={5}
            max={90}
            value={params.forecastDays}
            onChange={(e) => setParams((p) => ({ ...p, forecastDays: Math.max(5, Math.min(90, Number(e.target.value) || 20)) }))}
          />
        </label>
        <label className="flex flex-col gap-1 text-[8px] uppercase tracking-widest text-text-muted">
          Conf %
          <input
            className="bg-bg-primary border border-white/10 px-2 py-1 text-[10px] outline-none"
            type="number"
            min={90}
            max={99}
            value={params.confidenceLevel}
            onChange={(e) => setParams((p) => ({ ...p, confidenceLevel: Math.max(90, Math.min(99, Number(e.target.value) || 95)) }))}
          />
        </label>
      </div>
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-2">
          {applied ? (
            <AnimatedOverlayChart
              currentPrice={data.currentPrice ?? (data.forecast?.[0]?.price ?? 0)}
              forecast={(data.forecast ?? []).map((f: { price: number }) => f.price)}
              upper={(data.forecast ?? []).map((f: { upper95: number }) => f.upper95)}
              lower={(data.forecast ?? []).map((f: { lower95: number }) => f.lower95)}
              label={`OLS +${applied.forecastDays}D (${applied.confidenceLevel}% CI)`}
              lineColor="#f59e0b"
            />
          ) : null}
          <StatRow label="Trend" value={data.trendDirection} color="text-bullish" />
          <StatRow label="Drift" value={`${((data.dailyDriftPct || 0) * 100).toFixed(3)}%/day`} />
          <StatRow label="R-Squared" value={data.rSquaredLabel} />
        </div>
      )}
    </div>
  )
}

function RiskParityModule() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchAPI<any>('/quant/optimize/risk-parity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickers: ['AAPL', 'MSFT', 'NVDA', 'TLT', 'GLD'] }),
      })
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Risk parity request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 font-mono">
      <button onClick={run} className="w-full bg-accent py-1 text-[9px] font-black uppercase mb-3">Equalize Risk</button>
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : data && data.weights && (
        <div className="space-y-1">
          {Object.entries(data.weights).map(([t, w]: any) => (
            <StatRow key={t} label={t} value={`${((w as number) * 100).toFixed(1)}%`} />
          ))}
        </div>
      )}
    </div>
  )
}

function KellyModule() {
  const [form, setForm] = useState({ ticker: 'AAPL', win: 0.55, avgW: 1.5, avgL: 1.0 })
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setError(null)
    try {
      const payload = await fetchAPI<any>('/quant/optimize/kelly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: form.ticker.toUpperCase(), winRate: form.win, avgWin: form.avgW, avgLoss: form.avgL }),
      })
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kelly optimization failed')
      setData(null)
    }
  }

  return (
    <div className="p-3 font-mono">
      <div className="grid grid-cols-2 gap-1 mb-2">
        <input className="bg-bg-primary border border-white/10 px-2 py-1 text-[9px]" value={form.win} onChange={e => setForm({...form, win: Number(e.target.value)})} placeholder="WIN RATE" />
        <input className="bg-bg-primary border border-white/10 px-2 py-1 text-[9px]" value={form.avgW} onChange={e => setForm({...form, avgW: Number(e.target.value)})} placeholder="AVG WIN" />
      </div>
      <button onClick={run} className="w-full bg-accent py-1 text-[9px] font-black uppercase mb-3">Calculate Kelly</button>
      {error ? <ErrorState message={error} /> : data && (
        <div className="space-y-2">
          <StatRow label="Suggested %" value={`${((data.kellyFraction || 0) * 100).toFixed(1)}%`} color="text-accent" />
          <StatRow label="Edge" value={(data.edge || 0).toFixed(3)} />
        </div>
      )}
    </div>
  )
}

// ── Service Registry ────────────────────────────────────────

const QUANT_MODULES = [
  { id: 'quant-docs', name: 'Quant Docs', icon: BookOpen, description: 'Model math & logic documentation', component: QuantDocs },
  { id: 'backtest-lab', name: 'Backtest Lab', icon: HistoryIcon, description: 'Institutional strategy simulation', component: BacktestWindow },
  { id: 'risk-metrics', name: 'Portfolio Risk', icon: ShieldAlert, description: 'Sharpe, Sortino, VaR & Drawdown', component: RiskModule },
  { id: 'garch', name: 'GARCH(1,1)', icon: Zap, description: 'Volatility clustering & forecasting', component: GarchModule },
  { id: 'kalman', name: 'Kalman Filter', icon: Waves, description: 'Adaptive trend noise reduction', component: KalmanModule },
  { id: 'timesfm', name: 'TimesFM Forecast', icon: Cpu, description: 'Google foundation model inference', component: TimesFMModule },
  { id: 'monte-carlo', name: 'Monte Carlo', icon: Dices, description: 'Geometric Brownian path simulation', component: MonteCarloModule },
  { id: 'backtest', name: 'Backtest Engine', icon: RefreshCcw, description: 'Historical strategy simulation', component: BacktestModule },
  { id: 'mvo', name: 'MVO Optimizer', icon: Target, description: 'Mean-Variance weight optimization', component: MVOModule },
  { id: 'factor-exposure', name: 'Factor Exposure', icon: Binary, description: 'Barra-style risk decomposition', component: FactorModule },
  { id: 'regression', name: 'OLS Regression', icon: TrendingUp, description: 'Linear trend & drift forecasting', component: RegressionModule },
  { id: 'correlation', name: 'Correlation Matrix', icon: Layers, description: 'Cross-asset dependency analysis', component: CorrelationModule },
  { id: 'regime', name: 'Regime Detect', icon: Activity, description: 'K-Means state identification', component: RegimeModule },
  { id: 'options-bs', name: 'Black-Scholes', icon: BarChart3, description: 'Option pricing & Greeks engine', component: OptionsModule },
  { id: 'risk-parity', name: 'Risk Parity', icon: PieChart, description: 'Equal risk contribution weights', component: RiskParityModule },
  { id: 'kelly', name: 'Kelly Criterion', icon: LineChart, description: 'Optimal position sizing logic', component: KellyModule },
]

// ── Main Page ────────────────────────────────────────────────

export default function QuantPage() {
  return (
    <Suspense fallback={<div className="w-full h-full bg-bg-base" />}>
      <QuantPageContent />
    </Suspense>
  )
}

function QuantPageContent() {
  const { widgets, addWidget } = useWorkspace()
  const searchParams = useSearchParams()
  const tickerFromUrl = searchParams.get('ticker')

  // Seed default modules if the workspace is empty
  useEffect(() => {
    const hasQuantWidgets = widgets.some(w => QUANT_MODULES.some(m => m.id === w.type))
    if (!hasQuantWidgets) {
      addWidget('risk-metrics', 'Portfolio Risk')
      addWidget('garch', 'GARCH(1,1)')
      addWidget('kalman', 'Kalman Filter')
      addWidget('backtest', 'Backtest Engine')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="w-full h-full relative bg-bg-base">
      <div className="absolute inset-0 pointer-events-none z-[1000] opacity-[0.015] bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] bg-[length:100%_4px,3px_100%]" />
      <div className="absolute inset-0 pointer-events-none z-[1000] bg-[radial-gradient(circle_at_50%_-20%,rgba(79,110,247,0.05),transparent_50%)]" />
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: `radial-gradient(var(--color-border) 1.5px, transparent 1.5px)`, backgroundSize: '32px 32px' }} />

      <div className="absolute inset-0 overflow-visible pointer-events-auto">
        {widgets.map(widget => {
          const module = QUANT_MODULES.find(m => m.id === widget.type)
          if (!module) return null
          return (
            <WidgetWindow
              key={widget.id}
              widget={widget}
              dragHandleClassName="quant-window-drag-handle"
              cancelDragSelector="button,input,textarea,select,option,[role='button']"
            >
              <module.component ticker={tickerFromUrl} />
            </WidgetWindow>
          )
        })}
      </div>

      <div className="absolute top-4 bottom-16 right-4 w-72 bg-bg-elevated/90 backdrop-blur-xl border border-white/10 shadow-2xl flex flex-col pointer-events-auto overflow-hidden z-[50]">
        <div className="p-4 border-b border-white/10 bg-bg-header/50 flex justify-between items-start">
          <div>
            <h2 className="text-[11px] font-black text-white uppercase tracking-[0.2em] mb-1">Quant Command</h2>
            <p className="text-[8px] text-text-muted uppercase tracking-widest font-bold">{QUANT_MODULES.length} Active Analytical Vectors</p>
          </div>
          <button 
            onClick={() => addWidget('quant-docs', 'Quant Documentation')}
            className="p-1.5 bg-accent/10 border border-accent/30 rounded-sm hover:bg-accent/20 transition-colors"
            title="Open Documentation"
          >
            <BookOpen size={12} className="text-accent" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1">
          {QUANT_MODULES.map(module => (
            <button key={module.id} onClick={() => addWidget(module.id, module.name)} className="w-full group/btn flex items-start gap-3 p-3 bg-white/[0.03] hover:bg-accent/10 border border-white/10 hover:border-accent/50 transition-all text-left">
              <div className="mt-0.5 p-1.5 bg-bg-tertiary border border-white/15 rounded-sm group-hover/btn:bg-accent/20 group-hover/btn:border-accent/60 transition-colors">
                <module.icon size={14} className="text-text-muted group-hover/btn:text-accent transition-colors" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[10px] font-black text-text-secondary uppercase tracking-tighter truncate group-hover/btn:text-white transition-colors">{module.name}</h3>
                <p className="text-[8px] text-text-muted uppercase truncate mt-0.5 group-hover/btn:text-text-secondary transition-colors">{module.description}</p>
              </div>
            </button>
          ))}
        </div>
        <div className="p-3 bg-bg-base/50 border-t border-white/5">
          <div className="flex justify-between items-center text-[8px] font-mono text-text-disabled uppercase">
            <span>ENGINE: VER 4.0.2</span>
            <span className="text-bullish font-black">STABLE</span>
          </div>
        </div>
      </div>

      <div className="absolute bottom-4 left-4 right-4 h-10 flex items-center justify-between px-4 bg-bg-elevated/95 backdrop-blur-2xl border border-white/10 rounded-sm shadow-[0_0_30px_rgba(0,0,0,0.6)] pointer-events-auto z-[9999]">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />
              <div className="absolute inset-0 w-2 h-2 rounded-full bg-accent/40 animate-ping" />
            </div>
            <span className="text-[11px] font-black text-white uppercase tracking-[0.25em]">Quant <span className="text-accent">Terminal</span></span>
          </div>
          <div className="h-4 w-[1px] bg-white/10" />
          <div className="flex items-center gap-5 text-[9px] font-mono text-text-muted tracking-tight">
            <div className="flex items-center gap-1.5"><span className="opacity-40">STATION:</span><span className="text-accent font-bold">GT-QUANT-01</span></div>
            <div className="flex items-center gap-1.5"><span className="opacity-40">CPU:</span><span className="text-bullish font-bold">12.4%</span></div>
            <div className="flex items-center gap-1.5"><span className="opacity-40">THREADS:</span><span className="text-caution font-bold">14/64</span></div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-[9px] font-black text-text-muted uppercase tracking-widest">
            {widgets.filter(w => QUANT_MODULES.some(m => m.id === w.type)).length} ACTIVE VECTORS
          </div>
          <button 
            className="px-4 py-1.5 bg-accent/20 border border-accent/40 text-accent text-[9px] font-black uppercase tracking-widest hover:bg-accent hover:text-white transition-all active:scale-95" 
            onClick={() => window.location.reload()}
          >
            Clear Workspace
          </button>
        </div>
      </div>
    </div>
  )
}
