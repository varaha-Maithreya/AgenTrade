'use client'

import { useState, useEffect, useMemo, useRef, startTransition, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import type { IChartApi, UTCTimestamp } from 'lightweight-charts'
import { cn } from '@/lib/utils'
import { WidgetWindow } from '@/components/dashboard/WidgetWindow'
import { useWorkspace } from '@/lib/contexts/WorkspaceContext'
import { BacktestWindow } from '@/components/windows/BacktestWindow'
import { 
  getPortfolioRisk, 
  getGarch, 
  getKalman, 
  getFmpRealtimeChart,
  getMonteCarloStock,
  getRegressionForecast,
  getTimesFMForecast,
  getQuantBacktestResults,
  getOptionChain,
  runQuantBacktest,
  type RiskMetrics,
  type GarchResult,
  type KalmanResult,
  type FmpIntradayBar,
  type MonteCarloStockResult,
  type RegressionForecastResult,
  type TimesFMForecastResult,
  type QuantBacktestResult,
  type OptionChainResult,
} from '@/lib/api'
import { 
  Activity, BarChart3, LineChart, PieChart, Target, Zap, Waves, Cpu, Layers, 
  TrendingUp, Dices, RefreshCcw, ShieldAlert, Binary, Loader2, AlertCircle
} from 'lucide-react'

const TRADER_KEY = process.env.NEXT_PUBLIC_TRADER_KEY || 'your_secure_trader_key_here'

// ── Shared UI ────────────────────────────────────────────────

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
      <AlertCircle className="w-4 h-4 text-bearish" />
      <span className="text-[9px] font-black text-bearish uppercase tracking-wider leading-relaxed break-words max-w-full">
        {message || 'ANALYSIS_VECTOR_FAILURE'}
      </span>
      <button 
        onClick={() => window.location.reload()}
        className="mt-1 text-[7px] text-text-muted hover:text-accent underline uppercase tracking-widest"
      >
        Retry Vector
      </button>
    </div>
  )
}

async function fetchJsonOrThrow<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (!headers.has('X-TRADER-KEY')) headers.set('X-TRADER-KEY', TRADER_KEY)
  if (!headers.has('Content-Type') && init?.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(input, { ...init, headers })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Request failed (${res.status} ${res.statusText})`)
  }
  return (await res.json()) as T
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
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    setRevealed(false)
    const id = requestAnimationFrame(() => setRevealed(true))
    return () => cancelAnimationFrame(id)
  }, [currentPrice, forecast, upper, lower, label])

  if (!forecast?.length || !Number.isFinite(currentPrice) || currentPrice <= 0) return null

  const width = 320
  const height = 130
  const pad = 12

  const baseSeries = [currentPrice, ...forecast]
  const upperSeries = upper && upper.length === forecast.length ? [currentPrice, ...upper] : undefined
  const lowerSeries = lower && lower.length === forecast.length ? [currentPrice, ...lower] : undefined

  const allValues = [
    ...baseSeries,
    ...(upperSeries || []),
    ...(lowerSeries || []),
  ].filter((v) => Number.isFinite(v))

  const minV = Math.min(...allValues)
  const maxV = Math.max(...allValues)
  const span = Math.max(maxV - minV, 1e-6)
  const scaledMin = minV - span * 0.08
  const scaledMax = maxV + span * 0.08
  const n = baseSeries.length

  const px = (i: number) => pad + (i * (width - pad * 2)) / Math.max(n - 1, 1)
  const py = (v: number) => height - pad - ((v - scaledMin) / (scaledMax - scaledMin)) * (height - pad * 2)

  const pathFrom = (arr: number[]) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'} ${px(i).toFixed(2)} ${py(v).toFixed(2)}`).join(' ')
  const forecastPath = pathFrom(baseSeries)
  const upperPath = upperSeries ? pathFrom(upperSeries) : ''
  const lowerPath = lowerSeries ? pathFrom(lowerSeries) : ''
  const bandPath = upperSeries && lowerSeries
    ? `${upperPath} ${[...lowerSeries].reverse().map((v, idx) => {
        const i = lowerSeries.length - 1 - idx
        return `L ${px(i).toFixed(2)} ${py(v).toFixed(2)}`
      }).join(' ')} Z`
    : ''

  const yCurrent = py(currentPrice)
  const strokeLen = 800

  return (
    <div className="bg-bg-base/60 border border-white/10 rounded p-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[8px] text-text-muted uppercase tracking-widest">{label}</span>
        <span className="text-[8px] font-mono text-text-secondary">Now ${currentPrice.toFixed(2)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-28">
        <line x1={pad} y1={yCurrent} x2={width - pad} y2={yCurrent} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" />
        {bandPath && <path d={bandPath} fill="rgba(79,110,247,0.12)" stroke="none" />}
        {upperPath && <path d={upperPath} fill="none" stroke="rgba(79,110,247,0.45)" strokeWidth="1" strokeDasharray="4 3" />}
        {lowerPath && <path d={lowerPath} fill="none" stroke="rgba(79,110,247,0.45)" strokeWidth="1" strokeDasharray="4 3" />}
        <path
          d={forecastPath}
          fill="none"
          stroke={lineColor}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={strokeLen}
          strokeDashoffset={revealed ? 0 : strokeLen}
          style={{ transition: 'stroke-dashoffset 900ms ease-out' }}
        />
      </svg>
    </div>
  )
}

type CanvasTimeframe = '1D' | '5D' | '1M' | '3M'

const CANVAS_TIMEFRAME_CONFIG: Record<CanvasTimeframe, { interval: '5min' | '15min' | '1hour' | '4hour'; limit: number; pollMs: number }> = {
  '1D': { interval: '5min', limit: 96, pollMs: 15_000 },
  '5D': { interval: '15min', limit: 130, pollMs: 20_000 },
  '1M': { interval: '1hour', limit: 180, pollMs: 30_000 },
  '3M': { interval: '4hour', limit: 120, pollMs: 45_000 },
}

interface CanvasModelState {
  monte: MonteCarloStockResult | null
  regression: RegressionForecastResult | null
  timesfm: TimesFMForecastResult | null
  garch: GarchResult | null
  kalman: KalmanResult | null
  backtests: QuantBacktestResult[]
  optionChain: OptionChainResult | null
}

const EMPTY_CANVAS_MODEL_STATE: CanvasModelState = {
  monte: null,
  regression: null,
  timesfm: null,
  garch: null,
  kalman: null,
  backtests: [],
  optionChain: null,
}

function toUtcTimestamp(value: string): UTCTimestamp {
  return Math.floor(new Date(value).getTime() / 1000) as UTCTimestamp
}

function shiftIsoDays(base: string, days: number): string {
  const shifted = new Date(base)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString()
}

function formatClock(value: Date | null): string {
  if (!value) return '--:--:--'
  return value.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function formatSignedPercent(value: number): string {
  const sign = value >= 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}

function buildStrikeLadder(spot: number): number[] {
  const step = Math.max(2.5, Math.round((spot * 0.03) / 2.5) * 2.5)
  return [-3, -2, -1, 0, 1, 2, 3].map(offset => Number((spot + step * offset).toFixed(2)))
}

function ToggleChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.22em] border transition-colors',
        active
          ? 'border-accent bg-accent/15 text-accent'
          : 'border-white/10 text-text-muted hover:border-white/20 hover:text-white'
      )}
    >
      {children}
    </button>
  )
}

function MetricCard({ label, value, tone = 'text-white' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="border border-white/8 bg-bg-base/70 px-3 py-2">
      <div className="text-[8px] font-black uppercase tracking-[0.25em] text-text-disabled">{label}</div>
      <div className={cn('mt-1 text-[15px] font-black tracking-tight tabular-nums', tone)}>{value}</div>
    </div>
  )
}

function ProbabilityCone({ monte, spot }: { monte: MonteCarloStockResult | null; spot: number }) {
  if (!monte || !monte.confidenceBands.length || spot <= 0) return null

  const points = monte.confidenceBands.slice(0, 16)
  const values = points.flatMap(point => [point.p10, point.p50, point.p90].map((pct) => spot * (1 + pct)))
  const minValue = Math.min(...values)
  const maxValue = Math.max(...values)
  const span = Math.max(maxValue - minValue, 1)
  const width = 260
  const height = 120
  const pad = 14
  const x = (index: number) => pad + (index * (width - pad * 2)) / Math.max(points.length - 1, 1)
  const y = (value: number) => height - pad - ((value - minValue) / span) * (height - pad * 2)

  const upper = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(2)} ${y(spot * (1 + point.p90)).toFixed(2)}`).join(' ')
  const median = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(2)} ${y(spot * (1 + point.p50)).toFixed(2)}`).join(' ')
  const lowerPoints = [...points].reverse().map((point, index) => {
    const actualIndex = points.length - 1 - index
    return `L ${x(actualIndex).toFixed(2)} ${y(spot * (1 + point.p10)).toFixed(2)}`
  }).join(' ')

  return (
    <div className="border border-white/8 bg-bg-base/70 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[8px] font-black uppercase tracking-[0.24em] text-text-muted">Probability Cone</span>
        <span className="text-[8px] font-mono text-text-secondary">P10 / P50 / P90</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-32">
        <path d={`${upper} ${lowerPoints} Z`} fill="rgba(79,110,247,0.16)" stroke="none" />
        <path d={upper} fill="none" stroke="rgba(34,197,94,0.7)" strokeWidth="1.25" strokeDasharray="4 3" />
        <path d={median} fill="none" stroke="#4f6ef7" strokeWidth="2" />
      </svg>
    </div>
  )
}

function OptionSurface3D({ chain }: { chain: OptionChainResult | null }) {
  if (!chain || !chain.chains.length) return null

  const width = 280
  const height = 170
  const expiries = chain.chains.slice(0, 3)
  const maxPrice = Math.max(
    ...expiries.flatMap(expiry => expiry.legs.map(leg => Math.max(leg.call.price, leg.put.price))),
    1,
  )

  return (
    <div className="border border-white/8 bg-bg-base/70 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[8px] font-black uppercase tracking-[0.24em] text-text-muted">Synthetic Option Surface</span>
        <span className="text-[8px] font-mono text-text-secondary">Call premium structure</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36">
        {expiries.map((expiry, expiryIndex) => {
          const depthOffset = expiryIndex * 22
          return expiry.legs.slice(0, 7).map((leg, legIndex) => {
            const baseX = 18 + legIndex * 34 + depthOffset
            const baseY = 140 - expiryIndex * 18
            const barHeight = (leg.call.price / maxPrice) * 62
            const topY = baseY - barHeight

            return (
              <g key={`${expiry.daysToExpiry}-${leg.strike}`}>
                <polygon
                  points={`${baseX},${baseY} ${baseX + 18},${baseY - 8} ${baseX + 18},${topY - 8} ${baseX},${topY}`}
                  fill="rgba(79,110,247,0.82)"
                />
                <polygon
                  points={`${baseX + 18},${baseY - 8} ${baseX + 30},${baseY - 2} ${baseX + 30},${topY - 2} ${baseX + 18},${topY - 8}`}
                  fill="rgba(34,197,94,0.46)"
                />
                <polygon
                  points={`${baseX},${topY} ${baseX + 18},${topY - 8} ${baseX + 30},${topY - 2} ${baseX + 12},${topY + 6}`}
                  fill="rgba(255,255,255,0.16)"
                />
              </g>
            )
          })
        })}
      </svg>
      <div className="mt-2 flex gap-2 text-[8px] font-mono text-text-muted uppercase">
        {expiries.map(expiry => (
          <span key={expiry.daysToExpiry} className="border border-white/8 px-2 py-1">{expiry.daysToExpiry}D</span>
        ))}
      </div>
    </div>
  )
}

function QuantMarketCanvasModule({ ticker }: { ticker: string | null }) {
  const [symbol, setSymbol] = useState((ticker || 'NVDA').toUpperCase())
  const [timeframe, setTimeframe] = useState<CanvasTimeframe>('1D')
  const [bars, setBars] = useState<FmpIntradayBar[]>([])
  const [modelState, setModelState] = useState<CanvasModelState>(EMPTY_CANVAS_MODEL_STATE)
  const [loadingBars, setLoadingBars] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [liveMode, setLiveMode] = useState(true)
  const [replayMode, setReplayMode] = useState(false)
  const [replayIndex, setReplayIndex] = useState(0)
  const [showMonte, setShowMonte] = useState(true)
  const [showRegression, setShowRegression] = useState(true)
  const [showTimesFM, setShowTimesFM] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const chartContainerRef = useRef<HTMLDivElement | null>(null)
  const timeframeConfig = CANVAS_TIMEFRAME_CONFIG[timeframe]

  useEffect(() => {
    if (ticker) {
      setSymbol(ticker.toUpperCase())
    }
  }, [ticker])

  const visibleBars = useMemo(() => {
    if (!replayMode) return bars
    return bars.slice(0, Math.max(replayIndex + 1, Math.min(36, bars.length)))
  }, [bars, replayIndex, replayMode])

  const spot = visibleBars[visibleBars.length - 1]?.close
    ?? bars[bars.length - 1]?.close
    ?? modelState.regression?.currentPrice
    ?? modelState.monte?.currentPrice
    ?? 0

  const sessionChangePct = bars.length > 1
    ? ((bars[bars.length - 1].close - bars[0].open) / Math.max(bars[0].open, 1)) * 100
    : 0

  const loadBars = async (isBackground = false): Promise<FmpIntradayBar[]> => {
    if (!isBackground) {
      setLoadingBars(true)
    }

    try {
      const payload = await getFmpRealtimeChart(symbol, timeframeConfig.interval, timeframeConfig.limit)
      startTransition(() => {
        setBars(payload)
        if (!replayMode) {
          setReplayIndex(Math.max(payload.length - 1, 0))
        }
      })
      setLastUpdated(new Date())
      setError(null)
      return payload
    } catch (err) {
      if (!isBackground) {
        setError(err instanceof Error ? err.message : 'Market canvas failed to load')
      }
      return []
    } finally {
      if (!isBackground) {
        setLoadingBars(false)
      }
    }
  }

  const loadModels = async (spotHint: number) => {
    setLoadingModels(true)

    const results = await Promise.allSettled([
      getMonteCarloStock({ ticker: symbol, days: 30, numSimulations: 4000, currentPrice: spotHint > 0 ? spotHint : undefined }),
      getRegressionForecast({ ticker: symbol, lookbackDays: 120, forecastDays: 20 }),
      getTimesFMForecast(symbol, 20),
      getGarch(symbol),
      getKalman(symbol),
      getQuantBacktestResults({ ticker: symbol, limit: 3 }),
    ])

    const nextState: CanvasModelState = {
      monte: results[0].status === 'fulfilled' ? results[0].value : null,
      regression: results[1].status === 'fulfilled' ? results[1].value : null,
      timesfm: results[2].status === 'fulfilled' ? results[2].value : null,
      garch: results[3].status === 'fulfilled' ? results[3].value : null,
      kalman: results[4].status === 'fulfilled' ? results[4].value : null,
      backtests: results[5].status === 'fulfilled' ? results[5].value : [],
      optionChain: null,
    }

    const derivedSpot = spotHint
      || nextState.regression?.currentPrice
      || nextState.monte?.currentPrice
      || 0

    if (derivedSpot > 0) {
      try {
        nextState.optionChain = await getOptionChain({
          spot: derivedSpot,
          volatility: Math.max((nextState.garch?.annualizedVol ?? 24) / 100, 0.12),
          daysToExpiry: [7, 30, 90],
          strikes: buildStrikeLadder(derivedSpot),
          riskFreeRate: 0.045,
        })
      } catch {
        nextState.optionChain = null
      }
    }

    startTransition(() => setModelState(nextState))
    setLoadingModels(false)
  }

  const refreshAll = async () => {
    const latestBars = await loadBars()
    const latestSpot = latestBars[latestBars.length - 1]?.close ?? spot
    await loadModels(latestSpot)
  }

  useEffect(() => {
    refreshAll()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, timeframe])

  useEffect(() => {
    if (!liveMode || replayMode) return

    const timer = window.setInterval(() => {
      loadBars(true)
    }, timeframeConfig.pollMs)

    return () => window.clearInterval(timer)
  }, [liveMode, replayMode, symbol, timeframeConfig.pollMs, timeframeConfig.interval, timeframeConfig.limit])

  useEffect(() => {
    if (!replayMode || bars.length < 3) return

    const timer = window.setInterval(() => {
      setReplayIndex(prev => {
        if (prev >= bars.length - 1) {
          return 0
        }
        return prev + 1
      })
    }, 350)

    return () => window.clearInterval(timer)
  }, [bars.length, replayMode])

  useEffect(() => {
    let chart: IChartApi | null = null

    async function initChart() {
      const container = chartContainerRef.current
      if (!container || visibleBars.length === 0) return

      const { createChart } = await import('lightweight-charts')
      chart = createChart(container, {
        width: container.clientWidth,
        height: Math.max(container.clientHeight, 360),
        layout: {
          background: { color: '#0f111b' },
          textColor: '#7a8098',
          fontSize: 11,
        },
        grid: {
          vertLines: { color: '#202437' },
          horzLines: { color: '#202437' },
        },
        crosshair: {
          vertLine: { color: '#4f6ef760', width: 1 },
          horzLine: { color: '#4f6ef760', width: 1 },
        },
        rightPriceScale: { borderColor: '#262b3d' },
        timeScale: {
          borderColor: '#262b3d',
          timeVisible: true,
          secondsVisible: false,
        },
      })

      const candleSeries = chart.addCandlestickSeries({
        upColor: '#22c55e',
        downColor: '#ef4444',
        borderUpColor: '#22c55e',
        borderDownColor: '#ef4444',
        wickUpColor: '#22c55e88',
        wickDownColor: '#ef444488',
      })

      candleSeries.setData(visibleBars.map(bar => ({
        time: toUtcTimestamp(bar.date),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      })))

      const volumeSeries = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      })

      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.84, bottom: 0 },
      })

      volumeSeries.setData(visibleBars.map(bar => ({
        time: toUtcTimestamp(bar.date),
        value: bar.volume,
        color: bar.close >= bar.open ? '#22c55e30' : '#ef444430',
      })))

      const lastVisible = visibleBars[visibleBars.length - 1]
      const anchorPrice = lastVisible.close

      if (showMonte && modelState.monte?.confidenceBands.length) {
        const monteBands = modelState.monte.confidenceBands.slice(1, 18)
        const p10Series = chart.addLineSeries({ color: '#ef4444', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })
        const p50Series = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
        const p90Series = chart.addLineSeries({ color: '#22c55e', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })

        p10Series.setData([
          { time: toUtcTimestamp(lastVisible.date), value: anchorPrice },
          ...monteBands.map(point => ({ time: toUtcTimestamp(shiftIsoDays(lastVisible.date, point.day)), value: anchorPrice * (1 + point.p10) })),
        ])
        p50Series.setData([
          { time: toUtcTimestamp(lastVisible.date), value: anchorPrice },
          ...monteBands.map(point => ({ time: toUtcTimestamp(shiftIsoDays(lastVisible.date, point.day)), value: anchorPrice * (1 + point.p50) })),
        ])
        p90Series.setData([
          { time: toUtcTimestamp(lastVisible.date), value: anchorPrice },
          ...monteBands.map(point => ({ time: toUtcTimestamp(shiftIsoDays(lastVisible.date, point.day)), value: anchorPrice * (1 + point.p90) })),
        ])
      }

      if (showRegression && modelState.regression?.forecast.length) {
        const forecastSeries = chart.addLineSeries({ color: '#f59e0b', lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
        const upperSeries = chart.addLineSeries({ color: '#f59e0b80', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })
        const lowerSeries = chart.addLineSeries({ color: '#f59e0b80', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })

        forecastSeries.setData([
          { time: toUtcTimestamp(lastVisible.date), value: anchorPrice },
          ...modelState.regression.forecast.map(point => ({ time: toUtcTimestamp(`${point.date}T00:00:00.000Z`), value: point.price })),
        ])
        upperSeries.setData([
          { time: toUtcTimestamp(lastVisible.date), value: anchorPrice },
          ...modelState.regression.forecast.map(point => ({ time: toUtcTimestamp(`${point.date}T00:00:00.000Z`), value: point.upper95 })),
        ])
        lowerSeries.setData([
          { time: toUtcTimestamp(lastVisible.date), value: anchorPrice },
          ...modelState.regression.forecast.map(point => ({ time: toUtcTimestamp(`${point.date}T00:00:00.000Z`), value: point.lower95 })),
        ])
      }

      if (showTimesFM && modelState.timesfm?.forecast?.length) {
        const timesfmSeries = chart.addLineSeries({ color: '#a78bfa', lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
        timesfmSeries.setData([
          { time: toUtcTimestamp(lastVisible.date), value: anchorPrice },
          ...modelState.timesfm.forecast.map(point => ({ time: toUtcTimestamp(shiftIsoDays(lastVisible.date, point.step)), value: Number(point.price) })),
        ])
      }

      chart.timeScale().fitContent()
    }

    initChart()

    const handleResize = () => {
      if (chart && chartContainerRef.current) {
        chart.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: Math.max(chartContainerRef.current.clientHeight, 360),
        })
      }
    }

    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
      if (chart) {
        chart.remove()
      }
    }
  }, [visibleBars, modelState, showMonte, showRegression, showTimesFM])

  return (
    <div className="h-full flex flex-col bg-[radial-gradient(circle_at_top,rgba(79,110,247,0.12),transparent_45%),linear-gradient(180deg,rgba(255,255,255,0.02),rgba(255,255,255,0))] font-mono">
      <div className="border-b border-white/10 px-3 py-2 bg-bg-elevated/80 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="w-28 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none"
              value={symbol}
              onChange={event => setSymbol(event.target.value.toUpperCase())}
            />
            {(['1D', '5D', '1M', '3M'] as CanvasTimeframe[]).map(option => (
              <ToggleChip key={option} active={timeframe === option} onClick={() => setTimeframe(option)}>
                {option}
              </ToggleChip>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ToggleChip active={liveMode} onClick={() => setLiveMode(prev => !prev)}>Live</ToggleChip>
            <ToggleChip active={replayMode} onClick={() => setReplayMode(prev => !prev)}>Replay</ToggleChip>
            <button onClick={refreshAll} className="px-3 py-1 text-[9px] font-black uppercase tracking-[0.2em] border border-white/10 text-text-muted hover:text-white hover:border-white/20">
              Refresh
            </button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <ToggleChip active={showMonte} onClick={() => setShowMonte(prev => !prev)}>Monte</ToggleChip>
          <ToggleChip active={showRegression} onClick={() => setShowRegression(prev => !prev)}>Regression</ToggleChip>
          <ToggleChip active={showTimesFM} onClick={() => setShowTimesFM(prev => !prev)}>TimesFM</ToggleChip>
          <span className="ml-auto text-[8px] font-black uppercase tracking-[0.22em] text-text-disabled">
            {loadingBars || loadingModels ? 'Modeling live market state' : `Updated ${formatClock(lastUpdated)}`}
          </span>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} />
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_320px] gap-3 p-3">
          <div className="min-h-0 flex flex-col gap-3">
            <div className="grid grid-cols-4 gap-2">
              <MetricCard label="Last" value={spot > 0 ? `$${spot.toFixed(2)}` : '--'} tone="text-white" />
              <MetricCard label="Session" value={formatSignedPercent(sessionChangePct)} tone={sessionChangePct >= 0 ? 'text-bullish' : 'text-bearish'} />
              <MetricCard label="Vol" value={modelState.garch ? `${modelState.garch.annualizedVol.toFixed(1)}%` : '--'} tone="text-accent" />
              <MetricCard label="Trend" value={modelState.kalman?.trend || modelState.regression?.trendDirection || '--'} tone="text-caution" />
            </div>

            <div className="flex-1 min-h-0 border border-white/8 bg-[#0b0d15] relative overflow-hidden">
              {loadingBars && bars.length === 0 ? <LoadingState message="STREAMING MARKET FABRIC..." /> : <div ref={chartContainerRef} className="absolute inset-0" />}
              {replayMode && bars.length > 1 ? (
                <div className="absolute left-3 right-3 bottom-3 bg-bg-elevated/85 border border-white/10 p-2 backdrop-blur">
                  <div className="flex items-center justify-between text-[8px] font-black uppercase tracking-[0.22em] text-text-muted mb-1">
                    <span>Replay position</span>
                    <span>{replayIndex + 1}/{bars.length}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(bars.length - 1, 0)}
                    value={replayIndex}
                    onChange={event => setReplayIndex(Number(event.target.value))}
                    className="w-full"
                  />
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-[1.05fr_0.95fr] gap-3">
              <ProbabilityCone monte={modelState.monte} spot={spot} />
              <div className="border border-white/8 bg-bg-base/70 p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[8px] font-black uppercase tracking-[0.24em] text-text-muted">Model Spread</span>
                  <span className="text-[8px] font-mono text-text-secondary">Realtime consensus</span>
                </div>
                <div className="space-y-1">
                  <StatRow label="Monte P50" value={modelState.monte ? `$${modelState.monte.endPricePercentiles.p50.toFixed(2)}` : '--'} color="text-accent" />
                  <StatRow label="Regression" value={modelState.regression?.forecast[0] ? `$${modelState.regression.forecast[0].price.toFixed(2)}` : '--'} color="text-caution" />
                  <StatRow label="TimesFM" value={modelState.timesfm?.forecast?.[0] ? `$${Number(modelState.timesfm.forecast[0].price).toFixed(2)}` : '--'} color="text-bullish" />
                  <StatRow label="Kalman Filter" value={modelState.kalman ? `$${modelState.kalman.filteredPrice.toFixed(2)}` : '--'} />
                  <StatRow label="Signal/Noise" value={modelState.kalman ? modelState.kalman.signalToNoise.toFixed(2) : '--'} />
                </div>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex flex-col gap-3 overflow-y-auto pr-1">
            <div className="border border-white/8 bg-bg-base/70 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[8px] font-black uppercase tracking-[0.24em] text-text-muted">Execution Tape</span>
                <span className={cn('text-[8px] font-black uppercase tracking-[0.22em]', liveMode ? 'text-bullish' : 'text-text-muted')}>
                  {liveMode ? 'Streaming' : 'Snapshot'}
                </span>
              </div>
              <div className="space-y-1.5 text-[9px]">
                <StatRow label="Bars loaded" value={bars.length || '--'} />
                <StatRow label="Replay mode" value={replayMode ? 'ACTIVE' : 'OFF'} color={replayMode ? 'text-accent' : 'text-text-primary'} />
                <StatRow label="Forecast horizon" value={modelState.regression ? `${modelState.regression.forecastDays}D` : '20D'} />
                <StatRow label="Monte sims" value={modelState.monte ? modelState.monte.numSimulations : '--'} />
                <StatRow label="TimesFM conf" value={modelState.timesfm?.metrics?.institutional_confidence != null ? `${(modelState.timesfm.metrics.institutional_confidence * 100).toFixed(0)}%` : '--'} color="text-bullish" />
              </div>
            </div>

            <div className="border border-white/8 bg-bg-base/70 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[8px] font-black uppercase tracking-[0.24em] text-text-muted">Backtest Ledger</span>
                <span className="text-[8px] font-mono text-text-secondary">Stored daily-bar runs</span>
              </div>
              {loadingModels && modelState.backtests.length === 0 ? <LoadingState message="SYNCING RUNBOOKS..." /> : (
                <div className="space-y-2">
                  {modelState.backtests.length > 0 ? modelState.backtests.map(run => (
                    <div key={`${run.strategy}-${run.runAt || run.startDate}`} className="border border-white/6 bg-black/10 px-3 py-2">
                      <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-[0.18em] text-white">
                        <span>{run.strategy.replace('_', ' ')}</span>
                        <span className={run.totalReturn >= 0 ? 'text-bullish' : 'text-bearish'}>{formatSignedPercent(run.totalReturn)}</span>
                      </div>
                      <div className="mt-1 space-y-1">
                        <StatRow label="Win rate" value={`${run.winRate.toFixed(1)}%`} />
                        <StatRow label="Sharpe" value={run.sharpeRatio != null ? run.sharpeRatio.toFixed(2) : '--'} />
                        <StatRow label="Trades" value={run.totalTrades} />
                      </div>
                    </div>
                  )) : <div className="text-[9px] text-text-muted">No stored runs for {symbol}. Execute a backtest to populate this tape.</div>}
                </div>
              )}
            </div>

            <OptionSurface3D chain={modelState.optionChain} />
          </div>
        </div>
      )}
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

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await getGarch(symbol)
      setData(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'GARCH request failed')
      setData(null)
    } finally { setLoading(false) }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <div className="flex gap-1 mb-3">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} placeholder="TICKER" />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Compute</button>
      </div>
      {loading ? <LoadingState message="RECURSIVE VARIANCE..." /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-3 animate-in fade-in duration-300">
          <StatRow label="Current Vol" value={`${(data.annualizedVol || 0).toFixed(1)}%`} color="text-accent" />
          <StatRow label="Long Run Vol" value={`${(data.longRunVol || 0).toFixed(1)}%`} />
          <StatRow label="Regime" value={data.regime} color={data.regime === 'HIGH' ? 'text-bearish' : 'text-bullish'} />
          <StatRow label="1D Forecast" value={`${(data.forecastNextDay || 0).toFixed(2)}%`} />
        </div>
      )}
    </div>
  )
}

function KalmanModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<KalmanResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'SPY')

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await getKalman(symbol)
      setData(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kalman request failed')
      setData(null)
    } finally { setLoading(false) }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <div className="flex gap-1 mb-3">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Filter</button>
      </div>
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-2">
          <StatRow label="Filtered Price" value={`$${(data.filteredPrice || 0).toFixed(2)}`} color="text-bullish" />
          <StatRow label="Trend" value={data.trend} color={data.trend === 'BULLISH' ? 'text-bullish' : 'text-bearish'} />
          <StatRow label="Velocity" value={(data.velocity || 0).toFixed(4)} />
          <StatRow label="SNR Ratio" value={(data.signalToNoise || 0).toFixed(2)} />
        </div>
      )}
    </div>
  )
}

function TimesFMModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'NVDA')

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchJsonOrThrow<any>(`/api/quant/timesfm/forecast?ticker=${symbol.toUpperCase()}&horizon=32`)
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'TimesFM request failed')
      setData(null)
    } finally { setLoading(false) }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <div className="flex gap-1 mb-3">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Infer</button>
      </div>
      {loading ? <LoadingState message="MODEL INFERENCE..." /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-3">
          <StatRow label="Confidence" value={`${((data.metrics?.institutional_confidence || 0) * 100).toFixed(0)}%`} color="text-bullish" />
          <AnimatedOverlayChart
            currentPrice={Number(data.current_price || data.currentPrice || data.lastPrice || data.forecast?.[0]?.price || 0)}
            forecast={(data.forecast || []).map((f: any) => Number(f.price || f.value || 0)).filter((v: number) => Number.isFinite(v) && v > 0)}
            label="TimesFM vs Current"
            lineColor="#22c55e"
          />
          <div className="p-2 bg-bg-base border border-white/5 rounded text-[9px] text-text-muted h-32 overflow-y-auto">
            {data.forecast?.slice(0, 10).map((f: any) => (
              <div key={f.step} className="flex justify-between py-1 border-b border-white/5">
                <span>DAY {f.step}</span>
                <span className="font-bold text-text-primary">${f.price}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function MonteCarloModule({ ticker }: { ticker: string | null }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [symbol, setTicker] = useState(ticker || 'AAPL')

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchJsonOrThrow<any>('/api/quant/montecarlo/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: symbol.toUpperCase(), days: 30, numSimulations: 5000 }),
      })
      setData(payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Monte Carlo request failed')
      setData(null)
    } finally { setLoading(false) }
  }

  return (
    <div className="p-3 h-full flex flex-col font-mono">
      <div className="flex gap-1 mb-3">
        <input className="flex-1 bg-bg-primary border border-white/10 px-2 py-1 text-[10px] uppercase outline-none" value={symbol} onChange={e => setTicker(e.target.value)} />
        <button onClick={run} className="bg-accent px-3 py-1 text-[9px] font-black uppercase">Simulate</button>
      </div>
      {loading ? <LoadingState message="GENERATING 5K PATHS..." /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-2">
          <AnimatedOverlayChart
            currentPrice={Number(data.currentPrice || 0)}
            forecast={(data.confidenceBands || [])
              .slice(1)
              .map((b: any) => Number(data.currentPrice || 0) * (1 + Number(b.p50 || 0)))}
            upper={(data.confidenceBands || [])
              .slice(1)
              .map((b: any) => Number(data.currentPrice || 0) * (1 + Number(b.p90 || 0)))}
            lower={(data.confidenceBands || [])
              .slice(1)
              .map((b: any) => Number(data.currentPrice || 0) * (1 + Number(b.p10 || 0)))}
            label="Monte Carlo Band (P10/P50/P90)"
            lineColor="#4f6ef7"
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
      )}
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
      const payload = await fetchJsonOrThrow<any>('/api/quant/factors/exposure', {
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
      const payload = await fetchJsonOrThrow<any>('/api/quant/optimize/mvo', {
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
      const payload = await fetchJsonOrThrow<any>('/api/quant/options/bs', {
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
      const payload = await fetchJsonOrThrow<any>('/api/quant/correlation?tickers=AAPL,MSFT,NVDA,AMZN,META,TSLA')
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
      const payload = await fetchJsonOrThrow<any>(`/api/quant/regime?ticker=${symbol.toUpperCase()}`)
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

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await fetchJsonOrThrow<any>('/api/quant/regression/forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: symbol.toUpperCase(), lookbackDays: 90, forecastDays: 30 }),
      })
      setData(payload)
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
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : data && (
        <div className="space-y-2">
          <AnimatedOverlayChart
            currentPrice={Number(data.currentPrice || 0)}
            forecast={(data.forecast || []).map((p: any) => Number(p.price || 0)).filter((v: number) => Number.isFinite(v) && v > 0)}
            upper={(data.forecast || []).map((p: any) => Number(p.upper95 || 0)).filter((v: number) => Number.isFinite(v) && v > 0)}
            lower={(data.forecast || []).map((p: any) => Number(p.lower95 || 0)).filter((v: number) => Number.isFinite(v) && v > 0)}
            label="Regression Projection + 95% Band"
            lineColor="#f59e0b"
          />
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
      const payload = await fetchJsonOrThrow<any>('/api/quant/optimize/risk-parity', {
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
      const payload = await fetchJsonOrThrow<any>('/api/quant/optimize/kelly', {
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
  { id: 'backtest-lab', name: 'Backtest Lab', icon: History, description: 'Institutional strategy simulation', component: BacktestWindow },
  { id: 'market-canvas', name: 'Market Canvas', icon: Activity, description: 'Live replay chart with quant overlays', component: QuantMarketCanvasModule },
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
      addWidget('market-canvas', 'Market Canvas')
      addWidget('risk-metrics', 'Portfolio Risk')
      addWidget('kalman', 'Kalman Filter')
      addWidget('garch', 'GARCH(1,1)')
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
        <div className="p-4 border-b border-white/10 bg-bg-header/50">
          <h2 className="text-[11px] font-black text-white uppercase tracking-[0.2em] mb-1">Quant Command</h2>
          <p className="text-[8px] text-text-muted uppercase tracking-widest font-bold">{QUANT_MODULES.length} Active Analytical Vectors</p>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1">
          {QUANT_MODULES.map(module => (
            <button key={module.id} onClick={() => addWidget(module.id, module.name)} className="w-full group flex items-start gap-3 p-3 hover:bg-white/5 border border-transparent hover:border-white/5 transition-all text-left">
              <div className="mt-0.5 p-1.5 bg-bg-tertiary border border-white/5 rounded-sm group-hover:border-accent/50 transition-colors">
                <module.icon size={14} className="text-text-muted group-hover:text-accent" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[10px] font-black text-text-primary uppercase tracking-tighter truncate group-hover:text-white">{module.name}</h3>
                <p className="text-[8px] text-text-muted uppercase truncate mt-0.5">{module.description}</p>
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
