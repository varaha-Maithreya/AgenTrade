'use client'

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import {
  Activity,
  BarChart3,
  LineChart,
  Pencil,
  RefreshCcw,
  Settings2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import {
  getAnalysis,
  getFmpRealtimeChart,
  getExtendedHoursBars,
  getKalman,
  getKalmanCompute,
  getMonteCarloStock,
  getRegressionForecast,
  getTimesFMForecast,
  type AnalysisData,
  type ExtendedHoursBars,
  type FmpIntradayBar,
  type GarchResult,
  type KalmanResult,
  type MonteCarloStockResult,
  type PricePoint,
  type RegressionForecastResult,
  type TimesFMForecastResult,
} from '@/lib/api'
import { cn, formatPrice, formatRelativeTime } from '@/lib/utils'
import { KalmanChartOverlay } from '@/components/chart/KalmanChartOverlay'

type MainSeriesApi = ISeriesApi<'Candlestick'> | ISeriesApi<'Line'>
type MarketTimeframe = '1D' | '3D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'
type ChartStyle = 'candles' | 'line'
type DrawerPanel = 'indicators' | 'settings' | null
type DrawingTool = 'none' | 'horizontal' | 'trend'

type IndicatorState = {
  volume: boolean
  sma20: boolean
  sma50: boolean
  sma200: boolean
  bollinger: boolean
  rsiPanel: boolean
  macdPanel: boolean
}

type QuantOverlayState = {
  monte: boolean
  regression: boolean
  timesfm: boolean
  kalman: boolean
  garch: boolean
}

type ChartSettings = {
  autoScale: boolean
  logScale: boolean
  topMargin: number
  bottomMargin: number
}

type HorizontalDrawing = {
  id: string
  type: 'horizontal'
  yPercent: number
}

type TrendDrawing = {
  id: string
  type: 'trend'
  startXPercent: number
  startYPercent: number
  endXPercent: number
  endYPercent: number
}

type Drawing = HorizontalDrawing | TrendDrawing

type OverlayState = {
  monte: MonteCarloStockResult | null
  regression: RegressionForecastResult | null
  timesfm: TimesFMForecastResult | null
  kalman: KalmanResult | null
  garch: GarchResult | null
}

type IndicatorSnapshot = {
  rsi14: number | null
  macdLine: number | null
  macdSignal: number | null
  macdHistogram: number | null
  bollingerWidthPct: number | null
}

type QuantModelParams = {
  monteDays: number
  monteSimulations: number
  regressionLookbackDays: number
  regressionForecastDays: number
  regressionConfidenceLevel: number
  timesfmHorizon: number
  kalmanSyncToChart: boolean
  kalmanDateRange: '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'
  kalmanProcessNoise: number
  kalmanMeasurementNoise: number
  garchRangeMode: 'chart' | 'custom'
  garchLookbackBars: number
  garchOmega: number
  garchAlpha: number
  garchBeta: number
}

type LocalGarchOverlay = {
  annualizedVolPct: number | null
  regime: 'LOW' | 'NORMAL' | 'HIGH' | null
  series: Array<{ time: UTCTimestamp; value: number }>
}
interface ProMarketChartProps {
  ticker: string
  history?: PricePoint[]
  analysis?: Partial<AnalysisData> | null
  initialTimeframe?: MarketTimeframe
  className?: string
  mode?: 'analysis' | 'quant'
  liveSimulation?: boolean
  historicalRange?: { start: string; end: string }
  quantParams?: Partial<QuantModelParams>
  quantOverlayPreset?: Partial<QuantOverlayState>
}

const TIMEFRAME_CONFIG: Record<MarketTimeframe, {
  label: string
  kind: 'intraday' | 'daily'
  interval?: '1min' | '5min' | '15min' | '30min' | '1hour' | '4hour'
  limit?: number
  analysisDays: number
  pollMs: number
}> = {
  '1D': { label: '1D', kind: 'intraday', interval: '1min', limit: 390, analysisDays: 30, pollMs: 45000 },
  '3D': { label: '3D', kind: 'intraday', interval: '5min', limit: 234, analysisDays: 30, pollMs: 60000 },
  '5D': { label: '5D', kind: 'intraday', interval: '5min', limit: 390, analysisDays: 45, pollMs: 60000 },
  '1M': { label: '1M', kind: 'daily', analysisDays: 30, pollMs: 180000 },
  '3M': { label: '3M', kind: 'daily', analysisDays: 90, pollMs: 300000 },
  '6M': { label: '6M', kind: 'daily', analysisDays: 180, pollMs: 300000 },
  '1Y': { label: '1Y', kind: 'daily', analysisDays: 365, pollMs: 600000 },
  ALL: { label: 'ALL', kind: 'daily', analysisDays: 2000, pollMs: 600000 },
}

const DEFAULT_INDICATORS: IndicatorState = {
  volume: true,
  sma20: true,
  sma50: true,
  sma200: false,
  bollinger: false,
  rsiPanel: true,
  macdPanel: true,
}

const DEFAULT_QUANT: QuantOverlayState = {
  monte: true,
  regression: true,
  timesfm: true,
  kalman: true,
  garch: false,
}

const DEFAULT_QUANT_PARAMS: QuantModelParams = {
  monteDays: 30,
  monteSimulations: 2000,
  regressionLookbackDays: 120,
  regressionForecastDays: 20,
  regressionConfidenceLevel: 95,
  timesfmHorizon: 20,
  kalmanSyncToChart: true,
  kalmanDateRange: '3M',
  kalmanProcessNoise: 0.05,
  kalmanMeasurementNoise: 2.0,
  garchRangeMode: 'chart',
  garchLookbackBars: 120,
  garchOmega: 0.000002,
  garchAlpha: 0.1,
  garchBeta: 0.85,
}

const DEFAULT_SETTINGS: ChartSettings = {
  autoScale: true,
  logScale: false,
  topMargin: 0.12,
  bottomMargin: 0.22,
}

function toUtcTimestamp(rawDate: string): UTCTimestamp {
  if (!rawDate) return 0 as UTCTimestamp
  const normalized = rawDate.includes('T') || rawDate.includes(':') ? rawDate : `${rawDate}T00:00:00.000Z`
  const ts = Math.floor(new Date(normalized).getTime() / 1000)
  return (Number.isFinite(ts) ? ts : 0) as UTCTimestamp
}

function shiftIsoDays(rawDate: string, days: number): string {
  const base = new Date(rawDate.includes('T') ? rawDate : `${rawDate}T00:00:00.000Z`)
  const shifted = new Date(base)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString()
}

function alignForecastDateToAnchorTime(anchorRawDate: string, forecastRawDate: string): UTCTimestamp {
  const anchor = new Date(anchorRawDate.includes('T') ? anchorRawDate : `${anchorRawDate}T00:00:00.000Z`)
  const forecastDateOnly = forecastRawDate.slice(0, 10)
  const forecastAtAnchorTime = new Date(Date.UTC(
    Number(forecastDateOnly.slice(0, 4)),
    Number(forecastDateOnly.slice(5, 7)) - 1,
    Number(forecastDateOnly.slice(8, 10)),
    anchor.getUTCHours(),
    anchor.getUTCMinutes(),
    anchor.getUTCSeconds(),
    anchor.getUTCMilliseconds(),
  ))
  return Math.floor(forecastAtAnchorTime.getTime() / 1000) as UTCTimestamp
}

function computeLocalGarchOverlay(
  bars: PricePoint[],
  params: QuantModelParams,
  rangeMode: 'chart' | 'custom',
): LocalGarchOverlay {
  const sourceBars = rangeMode === 'custom'
    ? bars.slice(-Math.max(20, Math.min(params.garchLookbackBars, bars.length)))
    : bars

  if (sourceBars.length < 30) {
    return { annualizedVolPct: null, regime: null, series: [] }
  }

  const closes = sourceBars.map((bar) => Number(bar.close || bar.price || 0)).filter((value) => Number.isFinite(value) && value > 0)
  if (closes.length < 30) {
    return { annualizedVolPct: null, regime: null, series: [] }
  }

  const returns: number[] = []
  for (let index = 1; index < closes.length; index += 1) {
    returns.push(Math.log(closes[index] / closes[index - 1]))
  }

  if (returns.length < 20) {
    return { annualizedVolPct: null, regime: null, series: [] }
  }

  const squaredReturns = returns.map((value) => value * value)
  const sampleVariance = squaredReturns.reduce((sum, value) => sum + value, 0) / squaredReturns.length

  const omega = Math.max(1e-8, Math.min(params.garchOmega, 0.01))
  const alpha = Math.max(0.01, Math.min(params.garchAlpha, 0.4))
  const betaCap = Math.max(0.5, 0.995 - alpha)
  const beta = Math.max(0.5, Math.min(params.garchBeta, betaCap))

  const variance: number[] = new Array(returns.length).fill(sampleVariance)
  variance[0] = sampleVariance
  for (let index = 1; index < returns.length; index += 1) {
    variance[index] = omega + alpha * (returns[index - 1] ** 2) + beta * variance[index - 1]
  }

  const series = variance
    .map((pointVariance, index) => ({
      time: toUtcTimestamp(sourceBars[index + 1]?.date ?? sourceBars[sourceBars.length - 1].date),
      value: Math.sqrt(Math.max(pointVariance, 0)) * Math.sqrt(252) * 100,
    }))
    .filter((point) => Number.isFinite(point.value))

  const annualizedVolPct = series[series.length - 1]?.value ?? null
  const longRunVariance = omega / Math.max(1e-6, 1 - alpha - beta)
  const longRunAnnualizedPct = Math.sqrt(Math.max(longRunVariance, 0)) * Math.sqrt(252) * 100
  const regime: 'LOW' | 'NORMAL' | 'HIGH' | null = annualizedVolPct == null
    ? null
    : annualizedVolPct < longRunAnnualizedPct * 0.7
      ? 'LOW'
      : annualizedVolPct > longRunAnnualizedPct * 1.5
        ? 'HIGH'
        : 'NORMAL'

  return { annualizedVolPct, regime, series }
}

function mapIntradayBars(bars: FmpIntradayBar[]): PricePoint[] {
  return (bars ?? []).map((bar) => ({
    date: bar.date,
    price: Number(bar.close),
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    volume: Number(bar.volume ?? 0),
  }))
}

function calculateSma(values: number[], period: number): Array<number | null> {
  let rollingSum = 0
  return values.map((value, index) => {
    rollingSum += value
    if (index >= period) {
      rollingSum -= values[index - period]
    }
    if (index < period - 1) {
      return null
    }
    return rollingSum / period
  })
}

function calculateBollinger(values: number[], period = 20, stdMultiplier = 2): Array<{ middle: number | null; upper: number | null; lower: number | null }> {
  const sma = calculateSma(values, period)
  return values.map((_, index) => {
    const middle = sma[index]
    if (middle == null || index < period - 1) {
      return { middle: null, upper: null, lower: null }
    }

    const window = values.slice(index - period + 1, index + 1)
    const variance = window.reduce((sum, point) => sum + (point - middle) ** 2, 0) / period
    const deviation = Math.sqrt(variance)
    return {
      middle,
      upper: middle + deviation * stdMultiplier,
      lower: middle - deviation * stdMultiplier,
    }
  })
}

function calculateRsi(values: number[], period = 14): Array<number | null> {
  if (values.length === 0) {
    return []
  }

  const output: Array<number | null> = new Array(values.length).fill(null)
  if (values.length <= period) {
    return output
  }

  let avgGain = 0
  let avgLoss = 0
  for (let index = 1; index <= period; index += 1) {
    const delta = values[index] - values[index - 1]
    if (delta >= 0) {
      avgGain += delta
    } else {
      avgLoss += Math.abs(delta)
    }
  }
  avgGain /= period
  avgLoss /= period
  output[period] = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss))

  for (let index = period + 1; index < values.length; index += 1) {
    const delta = values[index] - values[index - 1]
    const gain = Math.max(delta, 0)
    const loss = Math.max(-delta, 0)
    avgGain = ((avgGain * (period - 1)) + gain) / period
    avgLoss = ((avgLoss * (period - 1)) + loss) / period
    output[index] = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss))
  }

  return output
}

function calculateEma(values: number[], period: number): Array<number | null> {
  if (values.length === 0) {
    return []
  }

  const smoothing = 2 / (period + 1)
  const output: Array<number | null> = new Array(values.length).fill(null)
  let previous: number | null = null

  values.forEach((value, index) => {
    if (index < period - 1) {
      return
    }
    if (index === period - 1) {
      const seed = values.slice(0, period).reduce((sum, point) => sum + point, 0) / period
      previous = seed
      output[index] = seed
      return
    }
    previous = value * smoothing + (previous ?? value) * (1 - smoothing)
    output[index] = previous
  })

  return output
}

function calculateMacd(values: number[]): { line: Array<number | null>; signal: Array<number | null>; histogram: Array<number | null> } {
  const ema12 = calculateEma(values, 12)
  const ema26 = calculateEma(values, 26)
  const macdLine = values.map((_, index) => {
    if (ema12[index] == null || ema26[index] == null) {
      return null
    }
    return (ema12[index] ?? 0) - (ema26[index] ?? 0)
  })

  const macdValues = macdLine.map((value) => value ?? 0)
  const signalLineRaw = calculateEma(macdValues, 9)
  const signalLine = macdLine.map((value, index) => (value == null ? null : signalLineRaw[index]))
  const histogram = macdLine.map((value, index) => {
    if (value == null || signalLine[index] == null) {
      return null
    }
    return value - (signalLine[index] ?? 0)
  })

  return { line: macdLine, signal: signalLine, histogram }
}

function formatSignedPercent(change: number): string {
  if (!Number.isFinite(change)) {
    return '--'
  }
  return `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`
}

function ToggleButton({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] transition-colors',
        active ? 'border-accent bg-accent/15 text-white' : 'border-white/10 text-text-muted hover:border-white/25 hover:text-white',
      )}
    >
      {children}
    </button>
  )
}

function DrawerSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-white/10 pb-4 last:border-b-0 last:pb-0">
      <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-text-muted">{title}</div>
      <div className="space-y-2">{children}</div>
    </div>
  )
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (next: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-[11px] text-text-secondary">
      <span>{label}</span>
      <button
        type="button"
        onClick={() => onChange(!value)}
        className={cn(
          'h-6 w-11 rounded-full border transition-colors',
          value ? 'border-accent bg-accent/25' : 'border-white/10 bg-white/5',
        )}
      >
        <span
          className={cn(
            'block h-4 w-4 rounded-full bg-white transition-transform',
            value ? 'translate-x-5' : 'translate-x-1',
          )}
        />
      </button>
    </label>
  )
}

function StatCard({ label, value, tone = 'text-white' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      <div className="text-[10px] uppercase tracking-[0.18em] text-text-muted">{label}</div>
      <div className={cn('mt-2 text-lg font-semibold tabular-nums', tone)}>{value}</div>
    </div>
  )
}

export function ProMarketChart({
  ticker,
  history,
  analysis,
  initialTimeframe = '3M',
  className,
  mode = 'analysis',
  liveSimulation = false,
  historicalRange,
  quantParams,
  quantOverlayPreset,
}: ProMarketChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const mainSeriesRef = useRef<MainSeriesApi | null>(null)

  const [timeframe, setTimeframe] = useState<MarketTimeframe>(initialTimeframe)
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candles')
  const [drawerPanel, setDrawerPanel] = useState<DrawerPanel>(null)
  const [drawingTool, setDrawingTool] = useState<DrawingTool>('none')
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const [pendingTrendPoint, setPendingTrendPoint] = useState<{ xPercent: number; yPercent: number } | null>(null)
  const [overlaySize, setOverlaySize] = useState({ width: 0, height: 0 })
  const [indicators, setIndicators] = useState<IndicatorState>(DEFAULT_INDICATORS)
  const [quantOverlays, setQuantOverlays] = useState<QuantOverlayState>({
    ...DEFAULT_QUANT,
    ...quantOverlayPreset,
  })
  const [settings, setSettings] = useState<ChartSettings>(DEFAULT_SETTINGS)
  const [bars, setBars] = useState<PricePoint[]>(history ?? analysis?.priceHistory ?? [])
  const [summary, setSummary] = useState<Partial<AnalysisData> | null>(analysis ?? null)
  const [overlayState, setOverlayState] = useState<OverlayState>({ monte: null, regression: null, timesfm: null, kalman: null, garch: null })
  const [loadingBars, setLoadingBars] = useState(false)
  const [loadingOverlays, setLoadingOverlays] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [chartVersion, setChartVersion] = useState(0)
  const [visibleTimeRange, setVisibleTimeRange] = useState<{ from: number; to: number } | null>(null)
  const [extendedHoursBars, setExtendedHoursBars] = useState<ExtendedHoursBars | null>(null)

  const timeframeConfig = TIMEFRAME_CONFIG[timeframe]
  const normalizedTicker = ticker.toUpperCase()
  const resolvedQuantParams = useMemo<QuantModelParams>(() => ({
    ...DEFAULT_QUANT_PARAMS,
    ...quantParams,
  }), [quantParams])
  const kalmanDateRange = resolvedQuantParams.kalmanSyncToChart
    ? (timeframe === '1D' || timeframe === '3D' || timeframe === '5D' ? '1M' : timeframe)
    : resolvedQuantParams.kalmanDateRange

  const hydratedBars = useMemo(() => {
    const closes = bars.map((bar) => Number(bar.close || bar.price || 0))
    const sma20 = calculateSma(closes, 20)
    const sma50 = calculateSma(closes, 50)
    const sma200 = calculateSma(closes, 200)
    const bollinger = calculateBollinger(closes)
    const rsiSeries = calculateRsi(closes)
    const macd = calculateMacd(closes)

    const enriched = bars.map((bar, index) => ({
      ...bar,
      close: Number(bar.close || bar.price || 0),
      open: Number(bar.open || bar.close || bar.price || 0),
      high: Number(bar.high || bar.close || bar.price || 0),
      low: Number(bar.low || bar.close || bar.price || 0),
      volume: Number(bar.volume || 0),
      sma20: sma20[index],
      sma50: sma50[index],
      sma200: sma200[index],
      bollingerUpper: bollinger[index]?.upper ?? null,
      bollingerMiddle: bollinger[index]?.middle ?? null,
      bollingerLower: bollinger[index]?.lower ?? null,
      rsi14: rsiSeries[index],
      macdLine: macd.line[index],
      macdSignal: macd.signal[index],
      macdHistogram: macd.histogram[index],
    }))

    return enriched
  }, [bars])

  const chartRangeBars = useMemo(() => {
    if (!visibleTimeRange) {
      return hydratedBars
    }

    const filtered = hydratedBars.filter((bar) => {
      if (!bar.date) return false
      const timestamp = toUtcTimestamp(bar.date)
      return Number.isFinite(timestamp) && timestamp > 0 && timestamp >= visibleTimeRange.from && timestamp <= visibleTimeRange.to
    })

    return filtered.length > 0 ? filtered : hydratedBars
  }, [hydratedBars, visibleTimeRange])

  const garchSourceBars = useMemo(
    () => (resolvedQuantParams.garchRangeMode === 'chart' ? chartRangeBars : hydratedBars),
    [chartRangeBars, hydratedBars, resolvedQuantParams.garchRangeMode],
  )

  const garchOverlay = useMemo(
    () => computeLocalGarchOverlay(garchSourceBars, resolvedQuantParams, resolvedQuantParams.garchRangeMode),
    [garchSourceBars, resolvedQuantParams],
  )

  const overlayAnchor = chartRangeBars[chartRangeBars.length - 1] ?? hydratedBars[hydratedBars.length - 1] ?? null

  const latestBar = hydratedBars[hydratedBars.length - 1] ?? null
  const previousBar = hydratedBars[hydratedBars.length - 2] ?? null
  const visibleChangePct = latestBar && previousBar && previousBar.close > 0
    ? ((latestBar.close - previousBar.close) / previousBar.close) * 100
    : 0

  const indicatorSnapshot = useMemo<IndicatorSnapshot>(() => {
    if (!latestBar) {
      return {
        rsi14: null,
        macdLine: null,
        macdSignal: null,
        macdHistogram: null,
        bollingerWidthPct: null,
      }
    }
    const width = latestBar.bollingerUpper != null && latestBar.bollingerLower != null && latestBar.close > 0
      ? ((latestBar.bollingerUpper - latestBar.bollingerLower) / latestBar.close) * 100
      : null

    return {
      rsi14: latestBar.rsi14 ?? null,
      macdLine: latestBar.macdLine ?? null,
      macdSignal: latestBar.macdSignal ?? null,
      macdHistogram: latestBar.macdHistogram ?? null,
      bollingerWidthPct: width,
    }
  }, [latestBar])

  const loadBars = useCallback(async (targetTimeframe?: MarketTimeframe) => {
    const activeTimeframe = targetTimeframe ?? timeframe
    const activeConfig = TIMEFRAME_CONFIG[activeTimeframe]
    setLoadingBars(true)
    setError(null)
    // Clear extended hours when switching away from intraday
    if (activeConfig.kind !== 'intraday') {
      setExtendedHoursBars(null)
    }
    try {
      if (activeConfig.kind === 'intraday' && activeConfig.interval && activeConfig.limit) {
        // Fetch FMP intraday + Yahoo extended hours in parallel
        const [intradayBars] = await Promise.all([
          getFmpRealtimeChart(normalizedTicker, activeConfig.interval, activeConfig.limit),
          getExtendedHoursBars(normalizedTicker).then(setExtendedHoursBars).catch(() => null),
        ])
        // Fallback: intraday unavailable (market closed / free FMP plan) — show EOD slice instead of blanking
        if (!intradayBars || intradayBars.length === 0) {
          const fallback = history && history.length > 0
            ? history.slice(-activeConfig.analysisDays)
            : (await getAnalysis(normalizedTicker, activeConfig.analysisDays)).priceHistory ?? []
          startTransition(() => {
            setBars(fallback)
            setLastUpdated(new Date().toISOString())
          })
        } else {
          startTransition(() => {
            setBars(mapIntradayBars(intradayBars))
            setLastUpdated(new Date().toISOString())
          })
        }
      } else if (history && history.length > 0 && history.length >= activeConfig.analysisDays) {
        startTransition(() => {
          setBars(history.slice(-activeConfig.analysisDays))
          setLastUpdated(new Date().toISOString())
        })
      } else {
        const payload = await getAnalysis(
          normalizedTicker,
          activeConfig.analysisDays,
        )
        startTransition(() => {
          setBars(payload.priceHistory ?? [])
          setSummary(payload)
          setLastUpdated(new Date().toISOString())
        })
      }
    } catch (caught) {
      // On error, keep existing bars visible rather than blanking the chart
      setError(caught instanceof Error ? caught.message : 'Chart data request failed')
    } finally {
      setLoadingBars(false)
    }
  }, [history, normalizedTicker, timeframe])

  const loadOverlays = useCallback(async (spotHint?: number) => {
    setLoadingOverlays(true)
    try {
      const currentSpot = spotHint ?? latestBar?.close ?? summary?.quote?.price ?? 0
      const [monte, regression, timesfm, kalman] = await Promise.allSettled([
        quantOverlays.monte
          ? getMonteCarloStock({
              ticker: normalizedTicker,
              days: resolvedQuantParams.monteDays,
              numSimulations: resolvedQuantParams.monteSimulations,
              currentPrice: currentSpot > 0 ? currentSpot : undefined,
            })
          : Promise.resolve(null),
        quantOverlays.regression
          ? getRegressionForecast({
              ticker: normalizedTicker,
              lookbackDays: resolvedQuantParams.regressionLookbackDays,
              forecastDays: resolvedQuantParams.regressionForecastDays,
              confidenceLevel: resolvedQuantParams.regressionConfidenceLevel,
            })
          : Promise.resolve(null),
        quantOverlays.timesfm ? getTimesFMForecast(normalizedTicker, resolvedQuantParams.timesfmHorizon) : Promise.resolve(null),
        quantOverlays.kalman
          ? getKalmanCompute(normalizedTicker, {
              dateRange: kalmanDateRange,
              processNoise: resolvedQuantParams.kalmanProcessNoise,
              measurementNoise: resolvedQuantParams.kalmanMeasurementNoise,
            })
          : Promise.resolve(null),
      ])

      startTransition(() => {
        setOverlayState({
          monte: monte.status === 'fulfilled' ? monte.value : null,
          regression: regression.status === 'fulfilled' ? regression.value : null,
          timesfm: timesfm.status === 'fulfilled' ? timesfm.value : null,
          garch: null,
          kalman: kalman.status === 'fulfilled' ? kalman.value : null,
        })
      })
    } finally {
      setLoadingOverlays(false)
    }
  }, [
    latestBar?.close,
    normalizedTicker,
    quantOverlays.kalman,
    quantOverlays.monte,
    quantOverlays.regression,
    quantOverlays.timesfm,
    resolvedQuantParams.monteDays,
    resolvedQuantParams.monteSimulations,
    resolvedQuantParams.kalmanMeasurementNoise,
    resolvedQuantParams.kalmanProcessNoise,
    resolvedQuantParams.kalmanSyncToChart,
    resolvedQuantParams.regressionConfidenceLevel,
    resolvedQuantParams.regressionForecastDays,
    resolvedQuantParams.regressionLookbackDays,
    resolvedQuantParams.timesfmHorizon,
    summary?.quote?.price,
    kalmanDateRange,
  ])

  const refreshAll = useCallback(async () => {
    await loadBars()
    await loadOverlays(latestBar?.close ?? summary?.quote?.price)
  }, [latestBar?.close, loadBars, loadOverlays, summary?.quote?.price])

  useEffect(() => {
    void loadBars()
  }, [loadBars, timeframe])

  useEffect(() => {
    if (hydratedBars.length === 0) {
      return
    }
    void loadOverlays(latestBar?.close ?? summary?.quote?.price)
  }, [hydratedBars.length, latestBar?.close, loadOverlays, summary?.quote?.price])

  useEffect(() => {
    if (timeframeConfig.kind !== 'intraday') {
      return undefined
    }
    const intervalId = window.setInterval(() => {
      void loadBars().then(() => {
        if (liveSimulation) {
          void loadOverlays()
        }
      })
    }, timeframeConfig.pollMs)
    return () => window.clearInterval(intervalId)
  }, [loadBars, loadOverlays, timeframeConfig, liveSimulation])

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return undefined
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) {
        return
      }
      setOverlaySize({ width: entry.contentRect.width, height: entry.contentRect.height })
      setChartVersion((current) => current + 1)
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let cancelled = false

    async function renderChart() {
      const container = containerRef.current
      if (!container || hydratedBars.length === 0) {
        return
      }

      const lightweightCharts = await import('lightweight-charts')
      if (cancelled) {
        return
      }

      chartRef.current?.remove()
      chartRef.current = null
      mainSeriesRef.current = null

      const chart = lightweightCharts.createChart(container, {
        width: container.clientWidth,
        height: Math.max(container.clientHeight, mode === 'quant' ? 460 : 400),
        layout: {
          background: { color: '#08101c' },
          textColor: '#93a0bb',
          fontSize: 11,
        },
        grid: {
          vertLines: { color: 'rgba(255,255,255,0.05)' },
          horzLines: { color: 'rgba(255,255,255,0.05)' },
        },
        crosshair: {
          vertLine: { color: 'rgba(94,234,212,0.45)', width: 1 },
          horzLine: { color: 'rgba(94,234,212,0.45)', width: 1 },
        },
        rightPriceScale: {
          borderColor: 'rgba(255,255,255,0.08)',
          autoScale: settings.autoScale,
          mode: settings.logScale ? 1 : 0,
          scaleMargins: { top: settings.topMargin, bottom: settings.bottomMargin },
        },
        timeScale: {
          borderColor: 'rgba(255,255,255,0.08)',
          timeVisible: timeframeConfig.kind === 'intraday',
          secondsVisible: false,
        },
      })

      const candleData = hydratedBars.map((bar) => ({
        time: toUtcTimestamp(bar.date),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      }))

      const lineData = hydratedBars.map((bar) => ({
        time: toUtcTimestamp(bar.date),
        value: bar.close,
      }))

      if (chartStyle === 'candles') {
        const candleSeries = chart.addCandlestickSeries({
          upColor: '#22c55e',
          downColor: '#ef4444',
          borderUpColor: '#22c55e',
          borderDownColor: '#ef4444',
          wickUpColor: 'rgba(34,197,94,0.6)',
          wickDownColor: 'rgba(239,68,68,0.6)',
        })
        candleSeries.setData(candleData)
        mainSeriesRef.current = candleSeries
      } else {
        const priceLine = chart.addLineSeries({
          color: '#7dd3fc',
          lineWidth: 2,
        })
        priceLine.setData(lineData)
        mainSeriesRef.current = priceLine
      }

      if (indicators.volume) {
        const volumeSeries = chart.addHistogramSeries({
          priceFormat: { type: 'volume' },
          priceScaleId: 'volume',
        })
        chart.priceScale('volume').applyOptions({
          scaleMargins: { top: 0.82, bottom: 0 },
        })
        volumeSeries.setData(hydratedBars.map((bar) => ({
          time: toUtcTimestamp(bar.date),
          value: bar.volume,
          color: bar.close >= bar.open ? 'rgba(34,197,94,0.28)' : 'rgba(239,68,68,0.28)',
        })))
      }

      const addIndicatorLine = (
        enabled: boolean,
        accessor: (bar: typeof hydratedBars[number]) => number | null,
        color: string,
        lineWidth: 1 | 2 | 3 | 4 = 1,
        lineStyle: 0 | 1 | 2 | 3 | 4 = 0,
      ) => {
        if (!enabled) {
          return
        }
        const series = chart.addLineSeries({ color, lineWidth, lineStyle, priceLineVisible: false, lastValueVisible: true })
        series.setData(hydratedBars
          .filter((bar) => accessor(bar) != null)
          .map((bar) => ({ time: toUtcTimestamp(bar.date), value: Number(accessor(bar)) })))
      }

      addIndicatorLine(indicators.sma20, (bar) => bar.sma20, '#f59e0b', 2)
      addIndicatorLine(indicators.sma50, (bar) => bar.sma50, '#2dd4bf', 2)
      addIndicatorLine(indicators.sma200, (bar) => bar.sma200, '#f472b6', 1, 2)
      addIndicatorLine(indicators.bollinger, (bar) => bar.bollingerUpper, 'rgba(125,211,252,0.6)', 1, 2)
      addIndicatorLine(indicators.bollinger, (bar) => bar.bollingerMiddle, 'rgba(148,163,184,0.8)', 1)
      addIndicatorLine(indicators.bollinger, (bar) => bar.bollingerLower, 'rgba(125,211,252,0.6)', 1, 2)

      // Extended hours overlay (pre-market + after-hours from Yahoo Finance)
      // Only shown on intraday timeframes where timestamps align with FMP bars
      if (timeframeConfig.kind === 'intraday' && extendedHoursBars) {
        if (extendedHoursBars.preMarket.length > 0) {
          const preSeries = chart.addLineSeries({
            color: 'rgba(147, 160, 187, 0.6)',
            lineWidth: 1,
            priceLineVisible: false,
            lastValueVisible: false,
          })
          preSeries.setData(
            extendedHoursBars.preMarket.map((bar) => ({ time: bar.time as UTCTimestamp, value: bar.close })),
          )
        }
        if (extendedHoursBars.postMarket.length > 0) {
          const postSeries = chart.addLineSeries({
            color: 'rgba(251, 191, 36, 0.6)',
            lineWidth: 1,
            priceLineVisible: false,
            lastValueVisible: false,
          })
          postSeries.setData(
            extendedHoursBars.postMarket.map((bar) => ({ time: bar.time as UTCTimestamp, value: bar.close })),
          )
        }
      }

      const anchor = overlayAnchor ?? hydratedBars[hydratedBars.length - 1]

      if (!anchor) {
        return
      }

      if (quantOverlays.monte && overlayState.monte?.confidenceBands?.length) {
        const monteBands = overlayState.monte.confidenceBands.slice(1) // Removed hardcoded .slice(1, 16)
        
        // Confidence Bands
        const p10Series = chart.addLineSeries({ color: 'rgba(239, 68, 68, 0.4)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })
        const p50Series = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
        const p90Series = chart.addLineSeries({ color: 'rgba(34, 197, 94, 0.4)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })

        const monteAnchorPt = { time: toUtcTimestamp(anchor.date), value: anchor.close }
        p10Series.setData([monteAnchorPt, ...monteBands
          .map((point) => ({ time: toUtcTimestamp(shiftIsoDays(anchor.date, point.day)), value: anchor.close * (1 + point.p10) }))
          .filter((p) => Number.isFinite(p.value) && p.time > 0)])
        p50Series.setData([monteAnchorPt, ...monteBands
          .map((point) => ({ time: toUtcTimestamp(shiftIsoDays(anchor.date, point.day)), value: anchor.close * (1 + point.p50) }))
          .filter((p) => Number.isFinite(p.value) && p.time > 0)])
        p90Series.setData([monteAnchorPt, ...monteBands
          .map((point) => ({ time: toUtcTimestamp(shiftIsoDays(anchor.date, point.day)), value: anchor.close * (1 + point.p90) }))
          .filter((p) => Number.isFinite(p.value) && p.time > 0)])

        // Multi-Path Simulation (Individual Paths)
        if (overlayState.monte.paths && overlayState.monte.paths.length > 0) {
          overlayState.monte.paths.forEach((path, i) => {
            const pathSeries = chart.addLineSeries({
              color: i % 2 === 0 ? 'rgba(56, 189, 248, 0.15)' : 'rgba(167, 139, 250, 0.15)',
              lineWidth: 1,
              priceLineVisible: false,
              lastValueVisible: false,
            })
            pathSeries.setData([
              { time: toUtcTimestamp(anchor.date), value: anchor.close },
              ...path.slice(1)
                .map((val, d) => ({
                  time: toUtcTimestamp(shiftIsoDays(anchor.date, d + 1)),
                  value: anchor.close * (1 + val),
                }))
                .filter((p) => Number.isFinite(p.value) && p.time > 0),
            ])
          })
        }
      }

      if (quantOverlays.regression && overlayState.regression?.forecast?.length) {
        const regressionSeries = chart.addLineSeries({ color: '#f59e0b', lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
        const upperSeries = chart.addLineSeries({ color: 'rgba(245,158,11,0.25)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })
        const lowerSeries = chart.addLineSeries({ color: 'rgba(245,158,11,0.25)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })

        const regressionAnchorPt = { time: toUtcTimestamp(anchor.date), value: anchor.close }
        const forecastData = overlayState.regression.forecast
          .map((point) => ({ time: alignForecastDateToAnchorTime(anchor.date, point.date), value: Number(point.price) }))
          .filter((p) => Number.isFinite(p.value) && p.time > 0)
        const upperData = overlayState.regression.forecast
          .map((point) => ({ time: alignForecastDateToAnchorTime(anchor.date, point.date), value: Number(point.upper95) }))
          .filter((p) => Number.isFinite(p.value) && p.time > 0)
        const lowerData = overlayState.regression.forecast
          .map((point) => ({ time: alignForecastDateToAnchorTime(anchor.date, point.date), value: Number(point.lower95) }))
          .filter((p) => Number.isFinite(p.value) && p.time > 0)

        regressionSeries.setData([regressionAnchorPt, ...forecastData])
        upperSeries.setData([regressionAnchorPt, ...upperData])
        lowerSeries.setData([regressionAnchorPt, ...lowerData])
      }

      if (quantOverlays.timesfm && overlayState.timesfm?.forecast?.length) {
        const timesfmSeries = chart.addLineSeries({ color: '#a78bfa', lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
        timesfmSeries.setData([
          { time: toUtcTimestamp(anchor.date), value: anchor.close },
          ...overlayState.timesfm.forecast
            .map((point) => {
              const explicitDate = (point as { date?: string }).date
              return {
                time: explicitDate ? alignForecastDateToAnchorTime(anchor.date, explicitDate) : toUtcTimestamp(shiftIsoDays(anchor.date, point.step)),
                value: Number(point.price),
              }
            })
            .filter((p) => Number.isFinite(p.value) && p.time > 0),
        ])
      }

      if (quantOverlays.garch && garchOverlay.series.length > 1) {
        const garchVolSeries = chart.addLineSeries({
          color: '#e879f9',
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: false,
          lineStyle: 2,
          priceScaleId: 'garch-vol',
        })
        chart.priceScale('garch-vol').applyOptions({
          scaleMargins: { top: 0.78, bottom: 0 },
          visible: false,
          autoScale: true,
          alignLabels: false,
        })
        garchVolSeries.setData(garchOverlay.series)
      }

      const syncVisibleRange = () => {
        const range = chart.timeScale().getVisibleRange()
        if (!range) return
        const from = Number(range.from)
        const to = Number(range.to)
        setVisibleTimeRange((prev) => {
          if (prev !== null && prev.from === from && prev.to === to) return prev
          return { from, to }
        })
      }

      chart.timeScale().fitContent()
      syncVisibleRange()
      chart.timeScale().subscribeVisibleTimeRangeChange(() => {
        if (cancelled) return
        syncVisibleRange()
        setChartVersion((current) => current + 1)
      })
      chartRef.current = chart
      setChartVersion((current) => current + 1)
    }

    renderChart().catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Chart render failed')
      }
    })

    return () => {
      cancelled = true
      chartRef.current?.remove()
      chartRef.current = null
      mainSeriesRef.current = null
    }
  }, [chartStyle, extendedHoursBars, garchOverlay.series, hydratedBars, indicators, mode, overlayAnchor, overlayState, quantOverlays, settings, timeframeConfig.kind])

  const projectedDrawings = useMemo(() => {
    if (!overlaySize.width || !overlaySize.height || drawings.length === 0) {
      return []
    }
    return drawings.map((drawing) => {
      if (drawing.type === 'horizontal') {
        return {
          ...drawing,
          y: drawing.yPercent * overlaySize.height,
        }
      }
      return {
        ...drawing,
        x1: drawing.startXPercent * overlaySize.width,
        y1: drawing.startYPercent * overlaySize.height,
        x2: drawing.endXPercent * overlaySize.width,
        y2: drawing.endYPercent * overlaySize.height,
      }
    })
  }, [drawings, overlaySize, chartVersion])

  const onOverlayClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (drawingTool === 'none') {
      return
    }
    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width || !bounds.height) {
      return
    }

    const xPercent = (event.clientX - bounds.left) / bounds.width
    const yPercent = (event.clientY - bounds.top) / bounds.height

    if (drawingTool === 'horizontal') {
      setDrawings((current) => [...current, { id: crypto.randomUUID(), type: 'horizontal', yPercent }])
      return
    }

    if (!pendingTrendPoint) {
      setPendingTrendPoint({ xPercent, yPercent })
      return
    }

    setDrawings((current) => ([
      ...current,
      {
        id: crypto.randomUUID(),
        type: 'trend',
        startXPercent: pendingTrendPoint.xPercent,
        startYPercent: pendingTrendPoint.yPercent,
        endXPercent: xPercent,
        endYPercent: yPercent,
      },
    ]))
    setPendingTrendPoint(null)
  }, [drawingTool, pendingTrendPoint])

  return (
    <div className={cn('rounded-[28px] border border-white/10 bg-[#07111f] shadow-[0_25px_80px_rgba(0,0,0,0.45)]', className)}>
      <div className="border-b border-white/10 bg-[radial-gradient(circle_at_top,rgba(45,212,191,0.16),transparent_48%),linear-gradient(180deg,rgba(255,255,255,0.04),rgba(255,255,255,0))] px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-accent">Legend Workspace</div>
              <div className="text-[10px] uppercase tracking-[0.24em] text-text-muted">{mode === 'quant' ? 'Quant terminal' : 'Analysis deck'}</div>
            </div>
            <div className="mt-3 flex items-end gap-3">
              <div className="text-3xl font-semibold tracking-tight text-white">{normalizedTicker}</div>
              <div className="pb-1 text-sm text-text-secondary">{summary?.companyName ?? normalizedTicker}</div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-text-muted">
              <span>Last sync {lastUpdated ? formatRelativeTime(lastUpdated) : 'pending'}</span>
              <span className={cn('font-medium', visibleChangePct >= 0 ? 'text-bullish' : 'text-bearish')}>{formatSignedPercent(visibleChangePct)}</span>
              {garchOverlay.regime ? <span>Vol regime {garchOverlay.regime}</span> : null}
              {overlayState.timesfm?.warning ? <span className="text-[#fbbf24]">TimesFM fallback active</span> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['1D', '3D', '5D', '1M', '3M', '6M', '1Y', 'ALL'] as MarketTimeframe[]).map((option) => (
              <ToggleButton
                key={option}
                active={timeframe === option}
                onClick={() => {
                  setTimeframe(option)
                }}
              >
                {option}
              </ToggleButton>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <ToggleButton active={chartStyle === 'candles'} onClick={() => setChartStyle('candles')}>
              <BarChart3 className="mr-1 inline h-3.5 w-3.5" /> Candles
            </ToggleButton>
            <ToggleButton active={chartStyle === 'line'} onClick={() => setChartStyle('line')}>
              <LineChart className="mr-1 inline h-3.5 w-3.5" /> Line
            </ToggleButton>
            <ToggleButton active={drawerPanel === 'indicators'} onClick={() => setDrawerPanel((current) => current === 'indicators' ? null : 'indicators')}>
              <SlidersHorizontal className="mr-1 inline h-3.5 w-3.5" /> Indicators
            </ToggleButton>
            <ToggleButton active={drawerPanel === 'settings'} onClick={() => setDrawerPanel((current) => current === 'settings' ? null : 'settings')}>
              <Settings2 className="mr-1 inline h-3.5 w-3.5" /> Scale
            </ToggleButton>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ToggleButton active={drawingTool === 'horizontal'} onClick={() => setDrawingTool((current) => current === 'horizontal' ? 'none' : 'horizontal')}>
              <Pencil className="mr-1 inline h-3.5 w-3.5" /> H-Line
            </ToggleButton>
            <ToggleButton active={drawingTool === 'trend'} onClick={() => setDrawingTool((current) => current === 'trend' ? 'none' : 'trend')}>
              <Activity className="mr-1 inline h-3.5 w-3.5" /> Trend
            </ToggleButton>
            <button
              onClick={() => {
                setDrawings([])
                setPendingTrendPoint(null)
              }}
              className="rounded-full border border-white/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-text-muted transition-colors hover:border-white/25 hover:text-white"
            >
              <Trash2 className="mr-1 inline h-3.5 w-3.5" /> Clear
            </button>
            <button
              onClick={() => void refreshAll()}
              className="rounded-full border border-accent/25 bg-accent/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-accent transition-colors hover:bg-accent/20"
            >
              <RefreshCcw className={cn('mr-1 inline h-3.5 w-3.5', loadingBars || loadingOverlays ? 'animate-spin' : '')} /> Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <StatCard label="Last" value={latestBar ? formatPrice(latestBar.close) : '--'} />
            <StatCard label="Change" value={formatSignedPercent(visibleChangePct)} tone={visibleChangePct >= 0 ? 'text-bullish' : 'text-bearish'} />
            <StatCard label="RSI 14" value={indicatorSnapshot.rsi14 != null ? indicatorSnapshot.rsi14.toFixed(1) : '--'} tone={indicatorSnapshot.rsi14 != null && indicatorSnapshot.rsi14 > 70 ? 'text-caution' : indicatorSnapshot.rsi14 != null && indicatorSnapshot.rsi14 < 30 ? 'text-bearish' : 'text-white'} />
            <StatCard label="Kalman" value={overlayState.kalman?.filteredPrice != null ? formatPrice(overlayState.kalman.filteredPrice) : '--'} tone="text-accent" />
          </div>

          <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-[#050b14]">
            <div ref={containerRef} className="h-[480px] w-full" />
            <KalmanChartOverlay kalmanResult={quantOverlays.kalman ? overlayState.kalman : null} hydratedBars={hydratedBars} chartApi={chartRef.current} chartVersion={chartVersion} />

            <div
              className={cn('absolute inset-0', drawingTool === 'none' ? 'pointer-events-none' : 'pointer-events-auto cursor-crosshair')}
              onClick={onOverlayClick}
            >
              <svg width="100%" height="100%" viewBox={`0 0 ${Math.max(overlaySize.width, 1)} ${Math.max(overlaySize.height, 1)}`} preserveAspectRatio="none">
                {projectedDrawings.map((drawing) => (
                  drawing.type === 'horizontal' ? (
                    <line key={drawing.id} x1={0} y1={drawing.y} x2={overlaySize.width} y2={drawing.y} stroke="#f8fafc" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.9" />
                  ) : (
                    <line key={drawing.id} x1={drawing.x1} y1={drawing.y1} x2={drawing.x2} y2={drawing.y2} stroke="#38bdf8" strokeWidth="2" opacity="0.95" />
                  )
                ))}
                {pendingTrendPoint ? (
                  <circle cx={pendingTrendPoint.xPercent * overlaySize.width} cy={pendingTrendPoint.yPercent * overlaySize.height} r={5} fill="#f59e0b" />
                ) : null}
              </svg>
            </div>

            {error ? (
              <div className="absolute inset-0 flex items-center justify-center bg-[#050b14]/90 px-6 text-center text-sm text-bearish">{error}</div>
            ) : null}

            {(loadingBars || loadingOverlays) && !latestBar ? (
              <div className="absolute inset-0 flex items-center justify-center bg-[#050b14]/88 text-sm text-text-secondary">Loading chart workspace…</div>
            ) : null}

            <div className="absolute left-4 top-4 flex flex-wrap gap-2">
              {(Object.entries(quantOverlays) as Array<[keyof QuantOverlayState, boolean]>).filter(([, enabled]) => enabled).map(([key]) => (
                <span key={key} className="rounded-full border border-white/10 bg-black/35 px-3 py-1 text-[10px] uppercase tracking-[0.22em] text-text-secondary">{key}</span>
              ))}
            </div>
          </div>

          {(indicators.rsiPanel || indicators.macdPanel) ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {indicators.rsiPanel ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="text-[10px] uppercase tracking-[0.22em] text-text-muted">RSI panel</div>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="text-4xl font-semibold text-white">{indicatorSnapshot.rsi14 != null ? indicatorSnapshot.rsi14.toFixed(1) : '--'}</div>
                    <div className={cn('rounded-full px-3 py-1 text-[10px] uppercase tracking-[0.22em]', indicatorSnapshot.rsi14 != null && indicatorSnapshot.rsi14 > 70 ? 'bg-caution/10 text-caution' : indicatorSnapshot.rsi14 != null && indicatorSnapshot.rsi14 < 30 ? 'bg-bearish/10 text-bearish' : 'bg-white/5 text-text-secondary')}>
                      {indicatorSnapshot.rsi14 != null && indicatorSnapshot.rsi14 > 70 ? 'Overbought' : indicatorSnapshot.rsi14 != null && indicatorSnapshot.rsi14 < 30 ? 'Oversold' : 'Balanced'}
                    </div>
                  </div>
                </div>
              ) : null}

              {indicators.macdPanel ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="text-[10px] uppercase tracking-[0.22em] text-text-muted">MACD panel</div>
                  <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.18em] text-text-muted">Line</div>
                      <div className="mt-1 font-semibold text-white">{indicatorSnapshot.macdLine != null ? indicatorSnapshot.macdLine.toFixed(3) : '--'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.18em] text-text-muted">Signal</div>
                      <div className="mt-1 font-semibold text-white">{indicatorSnapshot.macdSignal != null ? indicatorSnapshot.macdSignal.toFixed(3) : '--'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.18em] text-text-muted">Histogram</div>
                      <div className={cn('mt-1 font-semibold', indicatorSnapshot.macdHistogram != null && indicatorSnapshot.macdHistogram >= 0 ? 'text-bullish' : 'text-bearish')}>
                        {indicatorSnapshot.macdHistogram != null ? indicatorSnapshot.macdHistogram.toFixed(3) : '--'}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <div className="text-[10px] uppercase tracking-[0.22em] text-text-muted">Workspace summary</div>
              <div className="text-[10px] uppercase tracking-[0.22em] text-text-muted">{loadingOverlays ? 'Modeling' : 'Ready'}</div>
            </div>
            <div className="mt-4 space-y-2 text-sm">
              <div className="flex items-center justify-between text-text-secondary"><span>Bars loaded</span><span className="font-mono text-white">{hydratedBars.length}</span></div>
              <div className="flex items-center justify-between text-text-secondary"><span>Bollinger width</span><span className="font-mono text-white">{indicatorSnapshot.bollingerWidthPct != null ? `${indicatorSnapshot.bollingerWidthPct.toFixed(1)}%` : '--'}</span></div>
              <div className="flex items-center justify-between text-text-secondary"><span>TimesFM confidence</span><span className="font-mono text-white">{overlayState.timesfm?.metrics?.institutional_confidence != null ? `${(overlayState.timesfm.metrics.institutional_confidence * 100).toFixed(0)}%` : '--'}</span></div>
              <div className="flex items-center justify-between text-text-secondary"><span>GARCH annualized</span><span className="font-mono text-white">{garchOverlay.annualizedVolPct != null ? `${garchOverlay.annualizedVolPct.toFixed(1)}%` : '--'}</span></div>
            </div>
          </div>

          {drawerPanel ? (
            <div className="rounded-[24px] border border-white/10 bg-[#091323] p-4">
              {drawerPanel === 'indicators' ? (
                <div className="space-y-4">
                  <DrawerSection title="Price overlays">
                    <ToggleRow label="Volume" value={indicators.volume} onChange={(next) => setIndicators((current) => ({ ...current, volume: next }))} />
                    <ToggleRow label="SMA 20" value={indicators.sma20} onChange={(next) => setIndicators((current) => ({ ...current, sma20: next }))} />
                    <ToggleRow label="SMA 50" value={indicators.sma50} onChange={(next) => setIndicators((current) => ({ ...current, sma50: next }))} />
                    <ToggleRow label="SMA 200" value={indicators.sma200} onChange={(next) => setIndicators((current) => ({ ...current, sma200: next }))} />
                    <ToggleRow label="Bollinger bands" value={indicators.bollinger} onChange={(next) => setIndicators((current) => ({ ...current, bollinger: next }))} />
                  </DrawerSection>
                  <DrawerSection title="Signal panels">
                    <ToggleRow label="RSI panel" value={indicators.rsiPanel} onChange={(next) => setIndicators((current) => ({ ...current, rsiPanel: next }))} />
                    <ToggleRow label="MACD panel" value={indicators.macdPanel} onChange={(next) => setIndicators((current) => ({ ...current, macdPanel: next }))} />
                  </DrawerSection>
                  <DrawerSection title="Quant drawings">
                    <ToggleRow label="Monte Carlo cone" value={quantOverlays.monte} onChange={(next) => setQuantOverlays((current) => ({ ...current, monte: next }))} />
                    <ToggleRow label="Regression path" value={quantOverlays.regression} onChange={(next) => setQuantOverlays((current) => ({ ...current, regression: next }))} />
                    <ToggleRow label="TimesFM path" value={quantOverlays.timesfm} onChange={(next) => setQuantOverlays((current) => ({ ...current, timesfm: next }))} />
                    <ToggleRow label="Kalman rail" value={quantOverlays.kalman} onChange={(next) => setQuantOverlays((current) => ({ ...current, kalman: next }))} />
                    <ToggleRow label="GARCH volatility" value={quantOverlays.garch} onChange={(next) => setQuantOverlays((current) => ({ ...current, garch: next }))} />
                  </DrawerSection>
                </div>
              ) : (
                <div className="space-y-4">
                  <DrawerSection title="Scale behavior">
                    <ToggleRow label="Auto scale" value={settings.autoScale} onChange={(next) => setSettings((current) => ({ ...current, autoScale: next }))} />
                    <ToggleRow label="Log scale" value={settings.logScale} onChange={(next) => setSettings((current) => ({ ...current, logScale: next }))} />
                  </DrawerSection>
                  <DrawerSection title="Scale margins">
                    <label className="block text-[11px] text-text-secondary">
                      <div className="mb-2 flex items-center justify-between"><span>Top margin</span><span className="font-mono text-white">{settings.topMargin.toFixed(2)}</span></div>
                      <input type="range" min="0.05" max="0.3" step="0.01" value={settings.topMargin} onChange={(event) => setSettings((current) => ({ ...current, topMargin: Number(event.target.value) }))} className="w-full" />
                    </label>
                    <label className="block text-[11px] text-text-secondary">
                      <div className="mb-2 flex items-center justify-between"><span>Bottom margin</span><span className="font-mono text-white">{settings.bottomMargin.toFixed(2)}</span></div>
                      <input type="range" min="0.05" max="0.35" step="0.01" value={settings.bottomMargin} onChange={(event) => setSettings((current) => ({ ...current, bottomMargin: Number(event.target.value) }))} className="w-full" />
                    </label>
                  </DrawerSection>
                </div>
              )}
            </div>
          ) : null}

          <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
            <div className="text-[10px] uppercase tracking-[0.22em] text-text-muted">Drawing tools</div>
            <div className="mt-3 space-y-2 text-sm text-text-secondary">
              <div>Horizontal line: click once to place a level.</div>
              <div>Trend line: click twice to anchor a path.</div>
              <div>Drawings stay attached to this workspace until cleared.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}