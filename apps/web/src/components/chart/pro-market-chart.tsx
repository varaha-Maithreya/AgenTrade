'use client'

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { IChartApi, IPriceLine, ISeriesApi, MouseEventParams, SeriesType, Time, UTCTimestamp } from 'lightweight-charts'
import {
  Activity,
  BarChart3,
  LineChart,
  Loader2,
  Minus,
  RefreshCcw,
  Settings2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import {
  getAnalysis,
  getExtendedHoursBars,
  getFmpRealtimeChart,
  getKalmanCompute,
  getMonteCarloStock,
  getRegressionForecast,
  getTimesFMForecast,
  type AnalysisData,
  type ExtendedHoursBars,
  type FmpIntradayBar,
  type KalmanResult,
  type MonteCarloStockResult,
  type PricePoint,
  type RegressionForecastResult,
  type TimesFMForecastResult,
} from '@/lib/api'
import { calculateBollinger, calculateMacd, calculateRsi, calculateSma } from '@/lib/indicators'
import { cn, formatLargeNumber, formatPrice, formatRelativeTime } from '@/lib/utils'
import {
  addTradingDays,
  formatChartTime,
  isIntradaySeries,
  normalizeSeries,
  toChartTime,
  unixToExchangeTime,
} from './chart-time'
import { baseChartOptions, CHART_COLORS, LINE_STYLE, loadChartLib } from './chart-theme'
import { IndicatorPane, type PaneLevel, type PaneSeries } from './IndicatorPane'

type MainSeriesApi = ISeriesApi<'Candlestick'> | ISeriesApi<'Line'>
type MarketTimeframe = '1D' | '3D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'
type ChartStyle = 'candles' | 'line'
type PopoverPanel = 'indicators' | 'settings' | null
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

type AnchorPoint = { time: number; price: number }

type Drawing =
  | { id: string; type: 'horizontal'; price: number }
  | { id: string; type: 'trend'; start: AnchorPoint; end: AnchorPoint }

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

type ChartBar = {
  time: UTCTimestamp
  open: number
  high: number
  low: number
  close: number
  volume: number
}

type LinePoint = { time: number; value: number }

type PriceOverlayLine = {
  id: string
  label: string
  color: string
  lineWidth: 1 | 2
  lineStyle: number
  points: LinePoint[]
  /** Shown in the hover legend (bands and extended-hours lines are not). */
  legend: boolean
}

type RemoteState<T> = { data: T | null; loading: boolean; error: string | null }

interface ProMarketChartProps {
  ticker: string
  history?: PricePoint[]
  analysis?: Partial<AnalysisData> | null
  initialTimeframe?: MarketTimeframe
  className?: string
  mode?: 'analysis' | 'quant'
  /** Re-run enabled model overlays on every intraday poll. */
  liveSimulation?: boolean
  historicalRange?: { start: string; end: string }
  quantParams?: Partial<QuantModelParams>
  quantOverlayPreset?: Partial<QuantOverlayState>
}

const TIMEFRAMES: MarketTimeframe[] = ['1D', '3D', '5D', '1M', '3M', '6M', '1Y', 'ALL']

const TIMEFRAME_CONFIG: Record<MarketTimeframe, {
  kind: 'intraday' | 'daily'
  interval?: '1min' | '5min' | '15min' | '30min' | '1hour' | '4hour'
  limit?: number
  /** Calendar days of daily history to show (and to fall back to for intraday). */
  analysisDays: number
  pollMs: number
}> = {
  '1D': { kind: 'intraday', interval: '1min', limit: 390, analysisDays: 30, pollMs: 45000 },
  '3D': { kind: 'intraday', interval: '5min', limit: 234, analysisDays: 30, pollMs: 60000 },
  '5D': { kind: 'intraday', interval: '5min', limit: 390, analysisDays: 45, pollMs: 60000 },
  '1M': { kind: 'daily', analysisDays: 30, pollMs: 0 },
  '3M': { kind: 'daily', analysisDays: 90, pollMs: 0 },
  '6M': { kind: 'daily', analysisDays: 180, pollMs: 0 },
  '1Y': { kind: 'daily', analysisDays: 365, pollMs: 0 },
  ALL: { kind: 'daily', analysisDays: 2000, pollMs: 0 },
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
  monte: false,
  regression: false,
  timesfm: false,
  kalman: false,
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
  topMargin: 0.1,
  bottomMargin: 0.22,
}

const RIGHT_OFFSET = 4
const RSI_LEVELS: PaneLevel[] = [
  { price: 70, color: 'rgba(255,170,0,0.55)' },
  { price: 30, color: 'rgba(0,230,153,0.55)' },
]
const RSI_RANGE = { min: 0, max: 100 }
const IDLE: RemoteState<never> = { data: null, loading: false, error: null }

// ── Data helpers ─────────────────────────────────────────────

function toNumber(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function toChartBars(points: PricePoint[]): ChartBar[] {
  const mapped = points.map((point) => {
    const close = toNumber(point.close) || toNumber(point.price)
    const open = toNumber(point.open) || close
    return {
      time: (toChartTime(point.date) ?? 0) as UTCTimestamp,
      open,
      high: Math.max(toNumber(point.high) || close, open, close),
      low: Math.min(toNumber(point.low) || close, open, close),
      close,
      volume: toNumber(point.volume),
    }
  })
  return normalizeSeries(mapped, (bar) => bar.close > 0)
}

function mapIntradayBars(bars: FmpIntradayBar[]): PricePoint[] {
  return bars.map((bar) => ({
    date: bar.date,
    price: Number(bar.close),
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    volume: Number(bar.volume ?? 0),
  }))
}

function historySpan(points: PricePoint[]): { first: number; last: number } | null {
  let first = Infinity
  let last = -Infinity
  for (const point of points) {
    const time = toChartTime(point.date)
    if (time == null) continue
    first = Math.min(first, time)
    last = Math.max(last, time)
  }
  return Number.isFinite(first) ? { first, last } : null
}

/** Keeps the trailing `days` calendar days (not bar count: 365 bars is ~1.5 years). */
function sliceCalendarDays(points: PricePoint[], days: number): PricePoint[] {
  const span = historySpan(points)
  if (!span) return []
  const cutoff = span.last - days * 86400
  return points.filter((point) => (toChartTime(point.date) ?? 0) >= cutoff)
}

function coversCalendarDays(points: PricePoint[], days: number): boolean {
  const span = historySpan(points)
  // A few days of slack for weekends and holidays at the range start.
  return span != null && span.last - span.first >= (days - 5) * 86400
}

function toLinePoints<T>(rows: T[], accessor: (row: T, index: number) => { time: number | null; value: number | null | undefined }): LinePoint[] {
  const points: LinePoint[] = []
  for (let index = 0; index < rows.length; index += 1) {
    const { time, value } = accessor(rows[index], index)
    if (time != null && value != null && Number.isFinite(value)) points.push({ time, value })
  }
  return normalizeSeries(points)
}

function computeLocalGarch(bars: ChartBar[], params: QuantModelParams): { series: LinePoint[]; latestPct: number | null; longRunPct: number; regime: 'LOW' | 'NORMAL' | 'HIGH' | null } {
  const omega = Math.max(1e-8, Math.min(params.garchOmega, 0.01))
  const alpha = Math.max(0.01, Math.min(params.garchAlpha, 0.4))
  const beta = Math.max(0.5, Math.min(params.garchBeta, Math.max(0.5, 0.995 - alpha)))
  const longRunPct = Math.sqrt(omega / Math.max(1e-6, 1 - alpha - beta)) * Math.sqrt(252) * 100

  if (bars.length < 31) {
    return { series: [], latestPct: null, longRunPct, regime: null }
  }

  const returns: number[] = []
  for (let index = 1; index < bars.length; index += 1) {
    returns.push(Math.log(bars[index].close / bars[index - 1].close))
  }
  const sampleVariance = returns.reduce((sum, value) => sum + value * value, 0) / returns.length

  const series: LinePoint[] = []
  let variance = sampleVariance
  returns.forEach((_, index) => {
    if (index > 0) variance = omega + alpha * returns[index - 1] ** 2 + beta * variance
    series.push({ time: bars[index + 1].time, value: Math.sqrt(Math.max(variance, 0) * 252) * 100 })
  })

  const latestPct = series[series.length - 1]?.value ?? null
  const regime = latestPct == null ? null : latestPct < longRunPct * 0.7 ? 'LOW' : latestPct > longRunPct * 1.5 ? 'HIGH' : 'NORMAL'
  return { series, latestPct, longRunPct, regime }
}

function formatSignedPercent(change: number | null): string {
  if (change == null || !Number.isFinite(change)) return '--'
  return `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`
}

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof Error && caught.message ? caught.message : fallback
}

/** Fetches a model overlay whenever it is enabled and its request key changes. */
function useRemoteOverlay<T>(enabled: boolean, requestKey: string, fetcher: () => Promise<T>): RemoteState<T> {
  const [state, setState] = useState<RemoteState<T>>(IDLE)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  useEffect(() => {
    if (!enabled) {
      setState(IDLE)
      return undefined
    }
    let cancelled = false
    setState((current) => ({ ...current, loading: true, error: null }))
    fetcherRef.current()
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null })
      })
      .catch((caught) => {
        if (!cancelled) setState({ data: null, loading: false, error: errorMessage(caught, 'Model request failed') })
      })
    return () => {
      cancelled = true
    }
  }, [enabled, requestKey])

  return enabled ? state : IDLE
}

// ── Small UI pieces ──────────────────────────────────────────

function ToolbarButton({ active = false, children, onClick, title, disabled }: { active?: boolean; children: React.ReactNode; onClick: () => void; title?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-40',
        active ? 'border-accent/60 bg-accent/15 text-white' : 'border-white/10 text-text-muted hover:border-white/25 hover:text-white',
      )}
    >
      {children}
    </button>
  )
}

function PopoverSection({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-white/10 pb-3 last:border-b-0 last:pb-0">
      <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-text-muted">{title}</div>
      {note ? <div className="mb-2 text-[10px] leading-snug text-text-muted">{note}</div> : null}
      <div className="space-y-1.5">{children}</div>
    </div>
  )
}

function ToggleRow({ label, swatch, value, onChange, status, disabled }: {
  label: string
  swatch?: string
  value: boolean
  onChange: (next: boolean) => void
  status?: RemoteState<unknown>
  disabled?: boolean
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3 text-[11px] text-text-secondary', disabled && 'opacity-45')}>
      <span className="flex min-w-0 items-center gap-2">
        {swatch ? <span className="h-0.5 w-3 shrink-0 rounded" style={{ backgroundColor: swatch }} /> : null}
        <span className="truncate">{label}</span>
        {status?.loading ? <Loader2 className="h-3 w-3 shrink-0 animate-spin text-text-muted" /> : null}
        {status?.error ? <span className="truncate text-[10px] text-bearish" title={status.error}>failed</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!value)}
        className={cn('h-5 w-9 shrink-0 rounded-full border transition-colors', value ? 'border-accent bg-accent/30' : 'border-white/10 bg-white/5')}
      >
        <span className={cn('block h-3.5 w-3.5 rounded-full bg-white transition-transform', value ? 'translate-x-4' : 'translate-x-0.5')} />
      </button>
    </div>
  )
}

function LegendValue({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-text-muted">{label} </span>
      <span style={color ? { color } : undefined} className={color ? undefined : 'text-white'}>{value}</span>
    </span>
  )
}

/** OHLC + overlay values for the hovered bar (or the latest bar). Owns its own hover state so mouse moves don't re-render the whole chart. */
function PriceLegend({ chart, barsByTime, latestBar, lines, intraday }: {
  chart: IChartApi | null
  barsByTime: Map<number, ChartBar>
  latestBar: ChartBar | null
  lines: PriceOverlayLine[]
  intraday: boolean
}) {
  const [hoverTime, setHoverTime] = useState<number | null>(null)

  useEffect(() => {
    if (!chart) return undefined
    const handler = (param: MouseEventParams<Time>) => setHoverTime(param.time == null ? null : (param.time as number))
    chart.subscribeCrosshairMove(handler)
    return () => {
      try {
        chart.unsubscribeCrosshairMove(handler)
      } catch {
        // chart already disposed
      }
    }
  }, [chart])

  const lineMaps = useMemo(() => lines.filter((line) => line.legend).map((line) => ({
    line,
    values: new Map(line.points.map((point) => [point.time, point.value])),
    last: line.points[line.points.length - 1] ?? null,
  })), [lines])

  const bar = (hoverTime != null ? barsByTime.get(hoverTime) : null) ?? (hoverTime == null ? latestBar : null)
  const time = hoverTime ?? latestBar?.time ?? null
  const up = bar ? bar.close >= bar.open : true
  const tone = up ? CHART_COLORS.up : CHART_COLORS.down

  return (
    <div className="pointer-events-none absolute left-3 top-2 z-10 max-w-[calc(100%-96px)] space-y-1 font-mono text-[10px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        {time != null ? <span className="text-text-secondary">{formatChartTime(time, intraday)}</span> : null}
        {bar ? (
          <>
            <LegendValue label="O" value={formatPrice(bar.open)} color={tone} />
            <LegendValue label="H" value={formatPrice(bar.high)} color={tone} />
            <LegendValue label="L" value={formatPrice(bar.low)} color={tone} />
            <LegendValue label="C" value={formatPrice(bar.close)} color={tone} />
            {bar.volume > 0 ? <LegendValue label="Vol" value={formatLargeNumber(bar.volume)} /> : null}
          </>
        ) : null}
      </div>
      {lineMaps.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {lineMaps.map(({ line, values, last }) => {
            const value = hoverTime != null ? values.get(hoverTime) : last?.value
            return <LegendValue key={line.id} label={line.label} value={value != null ? formatPrice(value) : '--'} color={line.color} />
          })}
        </div>
      ) : null}
    </div>
  )
}

// ── Main component ───────────────────────────────────────────

export function ProMarketChart({
  ticker,
  history,
  analysis,
  initialTimeframe = '3M',
  className,
  mode = 'analysis',
  liveSimulation = false,
  quantParams,
  quantOverlayPreset,
}: ProMarketChartProps) {
  const normalizedTicker = ticker.toUpperCase()
  const containerRef = useRef<HTMLDivElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const mainSeriesRef = useRef<MainSeriesApi | null>(null)
  const fitKeyRef = useRef<string | null>(null)
  const timelineLengthRef = useRef(0)
  /** Visible logical range captured just before the series are torn down for a rebuild. */
  const savedRangeRef = useRef<{ from: number; to: number } | null>(null)
  const requestIdRef = useRef(0)
  const historyRef = useRef(history)
  historyRef.current = history

  const [chart, setChart] = useState<IChartApi | null>(null)
  const [mainSeries, setMainSeries] = useState<MainSeriesApi | null>(null)
  const [timeframe, setTimeframe] = useState<MarketTimeframe>(initialTimeframe)
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candles')
  const [popover, setPopover] = useState<PopoverPanel>(null)
  const [drawingTool, setDrawingTool] = useState<DrawingTool>('none')
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const [pendingTrend, setPendingTrend] = useState<AnchorPoint | null>(null)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [projectionTick, setProjectionTick] = useState(0)
  const [indicators, setIndicators] = useState<IndicatorState>(DEFAULT_INDICATORS)
  const [quantOverlays, setQuantOverlays] = useState<QuantOverlayState>({ ...DEFAULT_QUANT, ...quantOverlayPreset })
  const [settings, setSettings] = useState<ChartSettings>(DEFAULT_SETTINGS)
  const [bars, setBars] = useState<PricePoint[]>(() => {
    const seed = history ?? analysis?.priceHistory ?? []
    const config = TIMEFRAME_CONFIG[initialTimeframe]
    return config.kind === 'daily' && coversCalendarDays(seed, config.analysisDays) ? sliceCalendarDays(seed, config.analysisDays) : []
  })
  const [summary, setSummary] = useState<Partial<AnalysisData> | null>(analysis ?? null)
  const [extendedHours, setExtendedHours] = useState<ExtendedHoursBars | null>(null)
  const [loadingBars, setLoadingBars] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [overlayNonce, setOverlayNonce] = useState(0)
  const [visibleTimeRange, setVisibleTimeRange] = useState<{ from: number; to: number } | null>(null)

  const timeframeConfig = TIMEFRAME_CONFIG[timeframe]
  const params = useMemo<QuantModelParams>(() => ({ ...DEFAULT_QUANT_PARAMS, ...quantParams }), [quantParams])
  const historyKey = history?.length ? `${history.length}:${history[history.length - 1]?.date}` : ''

  useEffect(() => {
    if (analysis) setSummary(analysis)
  }, [analysis])

  // ── Bars ──

  const loadBars = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    const requestId = ++requestIdRef.current
    const config = TIMEFRAME_CONFIG[timeframe]
    if (!silent) setLoadingBars(true)

    const loadDaily = async (days: number): Promise<PricePoint[]> => {
      const local = historyRef.current ?? []
      if (coversCalendarDays(local, days)) return sliceCalendarDays(local, days)
      const payload = await getAnalysis(normalizedTicker, days)
      if (requestId === requestIdRef.current) setSummary(payload)
      return sliceCalendarDays(payload.priceHistory ?? [], days)
    }

    try {
      let nextBars: PricePoint[]
      let nextExtended: ExtendedHoursBars | null = null
      let nextNotice: string | null = null

      if (config.kind === 'intraday' && config.interval && config.limit) {
        const [intraday, extended] = await Promise.all([
          getFmpRealtimeChart(normalizedTicker, config.interval, config.limit).catch(() => [] as FmpIntradayBar[]),
          getExtendedHoursBars(normalizedTicker).catch(() => null),
        ])
        if (intraday.length > 0) {
          nextBars = mapIntradayBars(intraday)
          nextExtended = extended
        } else {
          nextBars = await loadDaily(config.analysisDays)
          nextNotice = 'Intraday feed unavailable (market closed or plan limit). Showing daily bars.'
        }
      } else {
        nextBars = await loadDaily(config.analysisDays)
      }

      if (requestId !== requestIdRef.current) return
      startTransition(() => {
        setBars(nextBars)
        setExtendedHours(nextExtended)
        setNotice(nextNotice)
        setError(null)
        setLastUpdated(new Date().toISOString())
      })
    } catch (caught) {
      // Keep whatever bars are on screen; the error is surfaced as a banner.
      if (requestId === requestIdRef.current) setError(errorMessage(caught, 'Chart data request failed'))
    } finally {
      if (requestId === requestIdRef.current) setLoadingBars(false)
    }
    // historyKey stands in for `history` so a new-but-identical array from the parent doesn't refetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedTicker, timeframe, historyKey])

  useEffect(() => {
    void loadBars()
  }, [loadBars])

  useEffect(() => {
    if (!timeframeConfig.pollMs) return undefined
    const intervalId = window.setInterval(() => {
      if (document.hidden) return
      void loadBars({ silent: true })
      if (liveSimulation) setOverlayNonce((current) => current + 1)
    }, timeframeConfig.pollMs)
    return () => window.clearInterval(intervalId)
  }, [liveSimulation, loadBars, timeframeConfig.pollMs])

  // A different ticker invalidates the bars and drawings on screen.
  const previousTickerRef = useRef(normalizedTicker)
  useEffect(() => {
    if (previousTickerRef.current === normalizedTicker) return
    previousTickerRef.current = normalizedTicker
    setBars([])
    setDrawings([])
    setPendingTrend(null)
    fitKeyRef.current = null
  }, [normalizedTicker])

  const chartBars = useMemo(() => toChartBars(bars), [bars])
  const barsAreIntraday = useMemo(() => isIntradaySeries(chartBars.map((bar) => bar.time)), [chartBars])
  const barsByTime = useMemo(() => new Map<number, ChartBar>(chartBars.map((bar) => [bar.time, bar])), [chartBars])
  const latestBar = chartBars[chartBars.length - 1] ?? null
  const firstBar = chartBars[0] ?? null
  const rangeChangePct = latestBar && firstBar && firstBar.close > 0 ? ((latestBar.close - firstBar.close) / firstBar.close) * 100 : null

  const studies = useMemo(() => {
    const closes = chartBars.map((bar) => bar.close)
    return {
      sma20: calculateSma(closes, 20),
      sma50: calculateSma(closes, 50),
      sma200: calculateSma(closes, 200),
      bollinger: calculateBollinger(closes),
      rsi: calculateRsi(closes),
      macd: calculateMacd(closes),
    }
  }, [chartBars])

  // ── Model overlays (daily-horizon models only make sense on daily bars) ──

  const modelsAvailable = chartBars.length > 0 && !barsAreIntraday
  const spotRef = useRef(0)
  spotRef.current = latestBar?.close ?? summary?.quote?.price ?? 0
  const kalmanDateRange: QuantModelParams['kalmanDateRange'] = params.kalmanSyncToChart
    ? (timeframe === '1D' || timeframe === '3D' || timeframe === '5D' ? '1M' : timeframe)
    : params.kalmanDateRange

  const monte = useRemoteOverlay<MonteCarloStockResult>(
    quantOverlays.monte && modelsAvailable,
    `${normalizedTicker}|${params.monteDays}|${params.monteSimulations}|${overlayNonce}`,
    () => getMonteCarloStock({
      ticker: normalizedTicker,
      days: params.monteDays,
      numSimulations: params.monteSimulations,
      currentPrice: spotRef.current > 0 ? spotRef.current : undefined,
    }),
  )
  const regression = useRemoteOverlay<RegressionForecastResult>(
    quantOverlays.regression && modelsAvailable,
    `${normalizedTicker}|${params.regressionLookbackDays}|${params.regressionForecastDays}|${params.regressionConfidenceLevel}|${overlayNonce}`,
    () => getRegressionForecast({
      ticker: normalizedTicker,
      lookbackDays: params.regressionLookbackDays,
      forecastDays: params.regressionForecastDays,
      confidenceLevel: params.regressionConfidenceLevel,
    }),
  )
  const timesfm = useRemoteOverlay<TimesFMForecastResult>(
    quantOverlays.timesfm && modelsAvailable,
    `${normalizedTicker}|${params.timesfmHorizon}|${overlayNonce}`,
    () => getTimesFMForecast(normalizedTicker, params.timesfmHorizon),
  )
  const kalman = useRemoteOverlay<KalmanResult>(
    quantOverlays.kalman && modelsAvailable,
    `${normalizedTicker}|${kalmanDateRange}|${params.kalmanProcessNoise}|${params.kalmanMeasurementNoise}|${overlayNonce}`,
    () => getKalmanCompute(normalizedTicker, {
      dateRange: kalmanDateRange,
      processNoise: params.kalmanProcessNoise,
      measurementNoise: params.kalmanMeasurementNoise,
    }),
  )
  const loadingOverlays = monte.loading || regression.loading || timesfm.loading || kalman.loading

  const garchBars = useMemo(() => {
    if (params.garchRangeMode === 'custom') return chartBars.slice(-Math.max(31, params.garchLookbackBars))
    if (!visibleTimeRange) return chartBars
    const visible = chartBars.filter((bar) => bar.time >= visibleTimeRange.from && bar.time <= visibleTimeRange.to)
    return visible.length >= 31 ? visible : chartBars
  }, [chartBars, params.garchLookbackBars, params.garchRangeMode, visibleTimeRange])
  const garch = useMemo(
    () => (quantOverlays.garch && modelsAvailable ? computeLocalGarch(garchBars, params) : null),
    [garchBars, modelsAvailable, params, quantOverlays.garch],
  )

  // ── Everything drawn on the price pane besides the main series ──

  const priceLines = useMemo<PriceOverlayLine[]>(() => {
    const lines: PriceOverlayLine[] = []
    const add = (line: Omit<PriceOverlayLine, 'lineWidth' | 'lineStyle' | 'legend'> & Partial<Pick<PriceOverlayLine, 'lineWidth' | 'lineStyle' | 'legend'>>) => {
      if (line.points.length === 0) return
      lines.push({ lineWidth: 2, lineStyle: LINE_STYLE.solid, legend: true, ...line })
    }
    const fromStudy = (values: Array<number | null>) => toLinePoints(chartBars, (bar, index) => ({ time: bar.time, value: values[index] }))

    if (indicators.sma20) add({ id: 'sma20', label: 'SMA20', color: CHART_COLORS.sma20, points: fromStudy(studies.sma20) })
    if (indicators.sma50) add({ id: 'sma50', label: 'SMA50', color: CHART_COLORS.sma50, points: fromStudy(studies.sma50) })
    if (indicators.sma200) add({ id: 'sma200', label: 'SMA200', color: CHART_COLORS.sma200, points: fromStudy(studies.sma200) })
    if (indicators.bollinger) {
      add({ id: 'bb-upper', label: 'BB↑', color: CHART_COLORS.bollinger, lineWidth: 1, lineStyle: LINE_STYLE.dashed, points: fromStudy(studies.bollinger.map((band) => band.upper)) })
      add({ id: 'bb-mid', label: 'BB', color: CHART_COLORS.bollingerMid, lineWidth: 1, legend: false, points: fromStudy(studies.bollinger.map((band) => band.middle)) })
      add({ id: 'bb-lower', label: 'BB↓', color: CHART_COLORS.bollinger, lineWidth: 1, lineStyle: LINE_STYLE.dashed, points: fromStudy(studies.bollinger.map((band) => band.lower)) })
    }

    if (barsAreIntraday && extendedHours) {
      const toExchange = (rows: ExtendedHoursBars['preMarket']) => toLinePoints(rows, (row) => ({ time: unixToExchangeTime(row.time), value: row.close }))
      add({ id: 'pre', label: 'Pre', color: CHART_COLORS.preMarket, lineWidth: 1, legend: false, points: toExchange(extendedHours.preMarket ?? []) })
      add({ id: 'post', label: 'Post', color: CHART_COLORS.postMarket, lineWidth: 1, legend: false, points: toExchange(extendedHours.postMarket ?? []) })
    }

    const anchor = latestBar
    if (anchor && !barsAreIntraday) {
      const start: LinePoint = { time: anchor.time, value: anchor.close }
      const future = (points: LinePoint[]) => [start, ...points.filter((point) => point.time > anchor.time)]

      if (monte.data?.confidenceBands?.length) {
        const bands = monte.data.confidenceBands.filter((band) => band.day > 0)
        const band = (key: 'p10' | 'p50' | 'p90') => future(toLinePoints(bands, (row) => ({ time: addTradingDays(anchor.time, row.day), value: anchor.close * (1 + row[key]) })))
        add({ id: 'mc-p90', label: 'MC P90', color: CHART_COLORS.monte, lineWidth: 1, lineStyle: LINE_STYLE.dashed, legend: false, points: band('p90') })
        add({ id: 'mc-p50', label: 'MC P50', color: CHART_COLORS.monte, points: band('p50') })
        add({ id: 'mc-p10', label: 'MC P10', color: CHART_COLORS.monte, lineWidth: 1, lineStyle: LINE_STYLE.dashed, legend: false, points: band('p10') })
      }

      if (regression.data?.forecast?.length) {
        const rows = regression.data.forecast
        const timeOf = (row: (typeof rows)[number]) => {
          const parsed = toChartTime(row.date)
          return parsed != null && parsed > anchor.time ? parsed : addTradingDays(anchor.time, row.day)
        }
        add({ id: 'reg-upper', label: 'OLS ↑', color: CHART_COLORS.regression, lineWidth: 1, lineStyle: LINE_STYLE.dashed, legend: false, points: future(toLinePoints(rows, (row) => ({ time: timeOf(row), value: row.upper95 }))) })
        add({ id: 'reg', label: 'OLS', color: CHART_COLORS.regression, points: future(toLinePoints(rows, (row) => ({ time: timeOf(row), value: row.price }))) })
        add({ id: 'reg-lower', label: 'OLS ↓', color: CHART_COLORS.regression, lineWidth: 1, lineStyle: LINE_STYLE.dashed, legend: false, points: future(toLinePoints(rows, (row) => ({ time: timeOf(row), value: row.lower95 }))) })
      }

      if (timesfm.data?.forecast?.length) {
        add({ id: 'timesfm', label: 'TimesFM', color: CHART_COLORS.timesfm, points: future(toLinePoints(timesfm.data.forecast, (row) => ({ time: addTradingDays(anchor.time, row.step), value: row.price }))) })
      }

      if (kalman.data?.history?.length) {
        const firstTime = chartBars[0]?.time ?? 0
        const kalmanPoints = toLinePoints(kalman.data.history, (row) => ({ time: toChartTime(row.date), value: row.filtered }))
        add({ id: 'kalman', label: 'Kalman', color: CHART_COLORS.kalman, lineStyle: LINE_STYLE.dashed, points: kalmanPoints.filter((point) => point.time >= firstTime && point.time <= anchor.time) })
      }
    }

    return lines
  }, [barsAreIntraday, chartBars, extendedHours, indicators.bollinger, indicators.sma20, indicators.sma200, indicators.sma50, kalman.data, latestBar, monte.data, regression.data, studies, timesfm.data])

  /** Every time slot on the main chart. Indicator panes use it so bar indexes line up. */
  const timeline = useMemo(() => {
    const times = new Set<number>(chartBars.map((bar) => bar.time))
    priceLines.forEach((line) => line.points.forEach((point) => times.add(point.time)))
    return [...times].sort((left, right) => left - right)
  }, [chartBars, priceLines])

  // ── Chart lifecycle ──

  useEffect(() => {
    let disposed = false
    let created: IChartApi | null = null
    void loadChartLib()
      .then(({ createChart }) => {
        const container = containerRef.current
        if (disposed || !container) return
        const options = baseChartOptions()
        created = createChart(container, {
          ...options,
          width: container.clientWidth,
          height: container.clientHeight,
          timeScale: { ...options.timeScale, lockVisibleTimeRangeOnResize: true },
        })
        setChart(created)
      })
      .catch((caught) => {
        if (!disposed) setError(errorMessage(caught, 'Chart failed to load'))
      })
    return () => {
      disposed = true
      created?.remove()
      setChart(null)
      setMainSeries(null)
      mainSeriesRef.current = null
    }
  }, [])

  useEffect(() => {
    chart?.applyOptions({
      rightPriceScale: {
        autoScale: settings.autoScale,
        mode: settings.logScale ? 1 : 0,
        scaleMargins: { top: settings.topMargin, bottom: settings.bottomMargin },
      },
      timeScale: { timeVisible: barsAreIntraday },
    })
  }, [barsAreIntraday, chart, settings])

  useEffect(() => {
    if (!chart || chartBars.length === 0) return undefined

    const timeScale = chart.timeScale()
    const previousRange = savedRangeRef.current
    const previousLength = timelineLengthRef.current
    const created: Array<ISeriesApi<SeriesType>> = []

    let main: MainSeriesApi
    if (chartStyle === 'candles') {
      const candles = chart.addCandlestickSeries({
        upColor: CHART_COLORS.up,
        downColor: CHART_COLORS.down,
        borderUpColor: CHART_COLORS.up,
        borderDownColor: CHART_COLORS.down,
        wickUpColor: CHART_COLORS.up,
        wickDownColor: CHART_COLORS.down,
      })
      candles.setData(chartBars.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })))
      main = candles
    } else {
      const line = chart.addLineSeries({ color: CHART_COLORS.line, lineWidth: 2 })
      line.setData(chartBars.map(({ time, close }) => ({ time, value: close })))
      main = line
    }
    created.push(main)

    if (indicators.volume && chartBars.some((bar) => bar.volume > 0)) {
      const volume = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'volume', priceLineVisible: false, lastValueVisible: false })
      chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
      volume.setData(chartBars.map((bar) => ({
        time: bar.time,
        value: bar.volume,
        color: bar.close >= bar.open ? CHART_COLORS.upVolume : CHART_COLORS.downVolume,
      })))
      created.push(volume)
    }

    priceLines.forEach((definition) => {
      const line = chart.addLineSeries({
        color: definition.color,
        lineWidth: definition.lineWidth,
        lineStyle: definition.lineStyle,
        priceLineVisible: false,
        lastValueVisible: definition.legend,
        crosshairMarkerVisible: false,
      })
      line.setData(definition.points.map((point) => ({ time: point.time as UTCTimestamp, value: point.value })))
      created.push(line)
    })

    mainSeriesRef.current = main
    setMainSeries(main)

    // Only reset the viewport for a new ticker/timeframe. Toggling an indicator or
    // a poll refresh keeps the user's zoom; if they were looking at the latest bars,
    // extend the view so new bars or forecast points stay visible.
    const fitKey = `${normalizedTicker}|${timeframe}|${barsAreIntraday}`
    if (fitKeyRef.current !== fitKey || !previousRange) {
      timeScale.fitContent()
      fitKeyRef.current = fitKey
    } else if (previousRange.to >= previousLength - 1) {
      timeScale.setVisibleLogicalRange({ from: previousRange.from, to: timeline.length - 1 + RIGHT_OFFSET })
    } else {
      timeScale.setVisibleLogicalRange(previousRange)
    }
    timelineLengthRef.current = timeline.length

    return () => {
      try {
        const range = chart.timeScale().getVisibleLogicalRange()
        savedRangeRef.current = range ? { from: range.from, to: range.to } : null
      } catch {
        savedRangeRef.current = null
      }
      mainSeriesRef.current = null
      setMainSeries(null)
      created.forEach((series) => {
        try {
          chart.removeSeries(series)
        } catch {
          // chart already disposed
        }
      })
    }
  }, [barsAreIntraday, chart, chartBars, chartStyle, indicators.volume, normalizedTicker, priceLines, timeframe, timeline])

  // GARCH in "chart range" mode follows the visible window (debounced while panning).
  useEffect(() => {
    if (!chart || !quantOverlays.garch || params.garchRangeMode !== 'chart') return undefined
    let timer: number | undefined
    const update = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const range = chart.timeScale().getVisibleRange()
        if (!range) return
        const next = { from: Number(range.from), to: Number(range.to) }
        setVisibleTimeRange((current) => (current && current.from === next.from && current.to === next.to ? current : next))
      }, 200)
    }
    update()
    chart.timeScale().subscribeVisibleLogicalRangeChange(update)
    return () => {
      window.clearTimeout(timer)
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(update)
      } catch {
        // chart already disposed
      }
    }
  }, [chart, params.garchRangeMode, quantOverlays.garch])

  // ── Drawings ──

  useEffect(() => {
    if (!mainSeries) return undefined
    const lines: IPriceLine[] = drawings
      .filter((drawing): drawing is Extract<Drawing, { type: 'horizontal' }> => drawing.type === 'horizontal')
      .map((drawing) => mainSeries.createPriceLine({
        price: drawing.price,
        color: CHART_COLORS.drawing,
        lineWidth: 1,
        lineStyle: LINE_STYLE.dashed,
        axisLabelVisible: true,
        title: '',
      }))
    return () => {
      lines.forEach((line) => {
        try {
          mainSeries.removePriceLine(line)
        } catch {
          // series already removed
        }
      })
    }
  }, [drawings, mainSeries])

  const hasTrendGeometry = pendingTrend != null || drawings.some((drawing) => drawing.type === 'trend')
  useEffect(() => {
    // Trend lines live in an SVG layer, so re-project them whenever the chart moves.
    if (!chart || !hasTrendGeometry) return undefined
    let frame = 0
    const schedule = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        setProjectionTick((current) => current + 1)
      })
    }
    chart.timeScale().subscribeVisibleLogicalRangeChange(schedule)
    chart.timeScale().subscribeSizeChange(schedule)
    chart.subscribeCrosshairMove(schedule)
    return () => {
      window.cancelAnimationFrame(frame)
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(schedule)
        chart.timeScale().unsubscribeSizeChange(schedule)
        chart.unsubscribeCrosshairMove(schedule)
      } catch {
        // chart already disposed
      }
    }
  }, [chart, hasTrendGeometry])

  useEffect(() => {
    if (drawingTool === 'none') return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawingTool('none')
        setPendingTrend(null)
        setCursor(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawingTool])

  useEffect(() => {
    if (!popover) return undefined
    const onPointerDown = (event: PointerEvent) => {
      if (!popoverRef.current?.contains(event.target as Node)) setPopover(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [popover])

  const eventToAnchor = useCallback((event: React.MouseEvent<HTMLDivElement>): { anchor: AnchorPoint; x: number; y: number } | null => {
    if (!chart || !mainSeries || timeline.length === 0) return null
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    const logical = chart.timeScale().coordinateToLogical(x)
    const price = mainSeries.coordinateToPrice(y)
    if (logical == null || price == null) return null
    const index = Math.max(0, Math.min(timeline.length - 1, Math.round(logical)))
    return { anchor: { time: timeline[index], price }, x, y }
  }, [chart, mainSeries, timeline])

  const onOverlayClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const hit = eventToAnchor(event)
    if (!hit) return
    if (drawingTool === 'horizontal') {
      setDrawings((current) => [...current, { id: crypto.randomUUID(), type: 'horizontal', price: hit.anchor.price }])
      setDrawingTool('none')
      return
    }
    if (drawingTool === 'trend') {
      if (!pendingTrend) {
        setPendingTrend(hit.anchor)
        return
      }
      setDrawings((current) => [...current, { id: crypto.randomUUID(), type: 'trend', start: pendingTrend, end: hit.anchor }])
      setPendingTrend(null)
      setCursor(null)
      setDrawingTool('none')
    }
  }, [drawingTool, eventToAnchor, pendingTrend])

  const project = useCallback((point: AnchorPoint) => {
    if (!chart || !mainSeries) return null
    const x = chart.timeScale().timeToCoordinate(point.time as UTCTimestamp)
    const y = mainSeries.priceToCoordinate(point.price)
    return x == null || y == null ? null : { x, y }
  }, [chart, mainSeries])

  const trendSegments = useMemo(() => {
    void projectionTick
    return drawings.flatMap((drawing) => {
      if (drawing.type !== 'trend') return []
      const start = project(drawing.start)
      const end = project(drawing.end)
      return start && end ? [{ id: drawing.id, start, end }] : []
    })
  }, [drawings, project, projectionTick])
  const pendingProjected = useMemo(() => {
    void projectionTick
    return pendingTrend ? project(pendingTrend) : null
  }, [pendingTrend, project, projectionTick])

  // ── Indicator panes ──

  const rsiSeries = useMemo<PaneSeries[]>(() => [{
    id: 'rsi',
    kind: 'line',
    color: CHART_COLORS.rsi,
    points: toLinePoints(chartBars, (bar, index) => ({ time: bar.time, value: studies.rsi[index] })),
  }], [chartBars, studies.rsi])

  const macdSeries = useMemo<PaneSeries[]>(() => {
    const at = (values: Array<number | null>) => toLinePoints(chartBars, (bar, index) => ({ time: bar.time, value: values[index] }))
    return [
      {
        id: 'macd-hist',
        kind: 'histogram',
        color: CHART_COLORS.up,
        points: at(studies.macd.histogram).map((point) => ({ ...point, color: point.value >= 0 ? CHART_COLORS.upVolume : CHART_COLORS.downVolume })),
      },
      { id: 'macd-line', kind: 'line', color: CHART_COLORS.macd, lineWidth: 1, points: at(studies.macd.line) },
      { id: 'macd-signal', kind: 'line', color: CHART_COLORS.macdSignal, lineWidth: 1, points: at(studies.macd.signal) },
    ]
  }, [chartBars, studies.macd])

  const garchSeries = useMemo<PaneSeries[]>(() => (garch ? [{ id: 'garch', kind: 'line', color: CHART_COLORS.garch, points: garch.series }] : []), [garch])
  const garchLevels = useMemo<PaneLevel[]>(() => (garch ? [{ price: garch.longRunPct, color: 'rgba(148,163,184,0.5)', title: 'LR' }] : []), [garch])

  const lastDefined = (values: Array<number | null>) => {
    for (let index = values.length - 1; index >= 0; index -= 1) {
      if (values[index] != null) return values[index]
    }
    return null
  }
  const latestRsi = lastDefined(studies.rsi)
  const latestMacd = { line: lastDefined(studies.macd.line), signal: lastDefined(studies.macd.signal), histogram: lastDefined(studies.macd.histogram) }
  const rsiTone = latestRsi == null ? undefined : latestRsi > 70 ? '#ffaa00' : latestRsi < 30 ? CHART_COLORS.up : CHART_COLORS.rsi

  // ── Render ──

  const refreshAll = () => {
    void loadBars()
    setOverlayNonce((current) => current + 1)
  }
  const toggleIndicator = (key: keyof IndicatorState) => (next: boolean) => setIndicators((current) => ({ ...current, [key]: next }))
  const toggleModel = (key: keyof QuantOverlayState) => (next: boolean) => setQuantOverlays((current) => ({ ...current, [key]: next }))
  const modelNote = modelsAvailable ? undefined : 'Model overlays forecast daily closes, so they are only plotted on daily bars (1M and longer).'
  const chartHeight = mode === 'quant' ? 480 : 420
  const showEmpty = !loadingBars && !error && chartBars.length === 0
  const modelStates: Array<[string, RemoteState<unknown>]> = [['Monte Carlo', monte], ['Regression', regression], ['TimesFM', timesfm], ['Kalman', kalman]]
  const modelWarnings = [
    ...(timesfm.data?.warning ? [`TimesFM: ${timesfm.data.warning}`] : []),
    ...modelStates.flatMap(([label, state]) => (state.error ? [`${label} failed: ${state.error}`] : [])),
  ]

  return (
    <div className={cn('overflow-hidden rounded-2xl border border-white/10 bg-[#07111f]', className)}>
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-3">
            <span className="text-2xl font-semibold tracking-tight text-white">{normalizedTicker}</span>
            <span className="truncate text-sm text-text-secondary">{summary?.companyName ?? ''}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-xl font-semibold tabular-nums text-white">{latestBar ? formatPrice(latestBar.close) : '--'}</span>
            <span className={cn('text-sm font-medium tabular-nums', (rangeChangePct ?? 0) >= 0 ? 'text-bullish' : 'text-bearish')}>
              {formatSignedPercent(rangeChangePct)}
              <span className="ml-1 text-[10px] font-normal uppercase tracking-wider text-text-muted">{timeframe}</span>
            </span>
            <span className="text-[11px] text-text-muted">
              {lastUpdated ? `Updated ${formatRelativeTime(lastUpdated)}` : loadingBars ? 'Loading…' : ''}
              {chartBars.length > 0 ? ` · ${chartBars.length} bars` : ''}
              {garch?.regime ? ` · Vol regime ${garch.regime}` : ''}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {TIMEFRAMES.map((option) => (
            <ToolbarButton key={option} active={timeframe === option} onClick={() => setTimeframe(option)}>
              {option}
            </ToolbarButton>
          ))}
        </div>
      </div>

      {/* Toolbar */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2" ref={popoverRef}>
        <div className="flex flex-wrap items-center gap-1">
          <ToolbarButton active={chartStyle === 'candles'} onClick={() => setChartStyle('candles')} title="Candlesticks">
            <BarChart3 className="h-3.5 w-3.5" /> Candles
          </ToolbarButton>
          <ToolbarButton active={chartStyle === 'line'} onClick={() => setChartStyle('line')} title="Close line">
            <LineChart className="h-3.5 w-3.5" /> Line
          </ToolbarButton>
          <span className="mx-1 h-4 w-px bg-white/10" />
          <ToolbarButton active={popover === 'indicators'} onClick={() => setPopover((current) => (current === 'indicators' ? null : 'indicators'))}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Indicators
          </ToolbarButton>
          <ToolbarButton active={popover === 'settings'} onClick={() => setPopover((current) => (current === 'settings' ? null : 'settings'))}>
            <Settings2 className="h-3.5 w-3.5" /> Scale
          </ToolbarButton>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <ToolbarButton
            active={drawingTool === 'horizontal'}
            title="Horizontal level: click once on the chart"
            onClick={() => {
              setPendingTrend(null)
              setDrawingTool((current) => (current === 'horizontal' ? 'none' : 'horizontal'))
            }}
          >
            <Minus className="h-3.5 w-3.5" /> Level
          </ToolbarButton>
          <ToolbarButton
            active={drawingTool === 'trend'}
            title="Trend line: click start and end points"
            onClick={() => {
              setPendingTrend(null)
              setDrawingTool((current) => (current === 'trend' ? 'none' : 'trend'))
            }}
          >
            <Activity className="h-3.5 w-3.5" /> Trend
          </ToolbarButton>
          <ToolbarButton
            disabled={drawings.length === 0 && !pendingTrend}
            title="Remove all drawings"
            onClick={() => {
              setDrawings([])
              setPendingTrend(null)
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear{drawings.length > 0 ? ` (${drawings.length})` : ''}
          </ToolbarButton>
          <ToolbarButton onClick={refreshAll} title="Reload bars and models">
            <RefreshCcw className={cn('h-3.5 w-3.5', (loadingBars || loadingOverlays) && 'animate-spin')} /> Refresh
          </ToolbarButton>
        </div>

        {popover ? (
          <div className="absolute left-4 top-full z-30 mt-1 w-72 rounded-xl border border-white/10 bg-[#0b1526] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white">{popover === 'indicators' ? 'Indicators' : 'Price scale'}</span>
              <button type="button" aria-label="Close" onClick={() => setPopover(null)} className="text-text-muted hover:text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {popover === 'indicators' ? (
              <div className="space-y-3">
                <PopoverSection title="Price overlays">
                  <ToggleRow label="Volume" value={indicators.volume} onChange={toggleIndicator('volume')} />
                  <ToggleRow label="SMA 20" swatch={CHART_COLORS.sma20} value={indicators.sma20} onChange={toggleIndicator('sma20')} />
                  <ToggleRow label="SMA 50" swatch={CHART_COLORS.sma50} value={indicators.sma50} onChange={toggleIndicator('sma50')} />
                  <ToggleRow label="SMA 200" swatch={CHART_COLORS.sma200} value={indicators.sma200} onChange={toggleIndicator('sma200')} />
                  <ToggleRow label="Bollinger bands (20, 2)" swatch={CHART_COLORS.bollinger} value={indicators.bollinger} onChange={toggleIndicator('bollinger')} />
                </PopoverSection>
                <PopoverSection title="Lower panes">
                  <ToggleRow label="RSI 14" swatch={CHART_COLORS.rsi} value={indicators.rsiPanel} onChange={toggleIndicator('rsiPanel')} />
                  <ToggleRow label="MACD (12, 26, 9)" swatch={CHART_COLORS.macd} value={indicators.macdPanel} onChange={toggleIndicator('macdPanel')} />
                  <ToggleRow label="GARCH(1,1) volatility" swatch={CHART_COLORS.garch} value={quantOverlays.garch} onChange={toggleModel('garch')} disabled={!modelsAvailable} />
                </PopoverSection>
                <PopoverSection title="Model overlays" note={modelNote}>
                  <ToggleRow label={`Monte Carlo ${params.monteDays}D (P10–P90)`} swatch={CHART_COLORS.monte} value={quantOverlays.monte} onChange={toggleModel('monte')} status={monte} disabled={!modelsAvailable} />
                  <ToggleRow label={`Regression ${params.regressionForecastDays}D (${params.regressionConfidenceLevel}% CI)`} swatch={CHART_COLORS.regression} value={quantOverlays.regression} onChange={toggleModel('regression')} status={regression} disabled={!modelsAvailable} />
                  <ToggleRow label={`TimesFM ${params.timesfmHorizon}D`} swatch={CHART_COLORS.timesfm} value={quantOverlays.timesfm} onChange={toggleModel('timesfm')} status={timesfm} disabled={!modelsAvailable} />
                  <ToggleRow label="Kalman filter" swatch={CHART_COLORS.kalman} value={quantOverlays.kalman} onChange={toggleModel('kalman')} status={kalman} disabled={!modelsAvailable} />
                </PopoverSection>
              </div>
            ) : (
              <div className="space-y-3">
                <PopoverSection title="Scale behavior">
                  <ToggleRow label="Auto scale" value={settings.autoScale} onChange={(next) => setSettings((current) => ({ ...current, autoScale: next }))} />
                  <ToggleRow label="Log scale" value={settings.logScale} onChange={(next) => setSettings((current) => ({ ...current, logScale: next }))} />
                </PopoverSection>
                <PopoverSection title="Scale margins">
                  {([['topMargin', 'Top', 0.02, 0.3], ['bottomMargin', 'Bottom', 0.02, 0.35]] as const).map(([key, label, min, max]) => (
                    <label key={key} className="block text-[11px] text-text-secondary">
                      <div className="mb-1 flex items-center justify-between"><span>{label}</span><span className="font-mono text-white">{Math.round(settings[key] * 100)}%</span></div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step="0.01"
                        value={settings[key]}
                        onChange={(event) => setSettings((current) => ({ ...current, [key]: Number(event.target.value) }))}
                        className="w-full accent-[var(--color-accent)]"
                      />
                    </label>
                  ))}
                  <button type="button" onClick={() => setSettings(DEFAULT_SETTINGS)} className="text-[10px] uppercase tracking-wider text-accent hover:text-white">Reset</button>
                </PopoverSection>
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* Status banners */}
      {(notice || (error && chartBars.length > 0) || modelWarnings.length > 0) ? (
        <div className="space-y-1 border-b border-white/10 px-4 py-2 text-[11px]">
          {error && chartBars.length > 0 ? <div className="text-bearish">Refresh failed: {error}. Showing the last loaded bars.</div> : null}
          {notice ? <div className="text-[#fbbf24]">{notice}</div> : null}
          {modelWarnings.map((warning) => <div key={warning} className="text-[#fbbf24]">{warning}</div>)}
        </div>
      ) : null}

      {/* Price pane */}
      <div className="relative" style={{ height: chartHeight }}>
        <div ref={containerRef} className="absolute inset-0" />

        <PriceLegend chart={chart} barsByTime={barsByTime} latestBar={latestBar} lines={priceLines} intraday={barsAreIntraday} />

        <div
          className={cn('absolute inset-0 z-20', drawingTool === 'none' ? 'pointer-events-none' : 'cursor-crosshair')}
          onClick={drawingTool === 'none' ? undefined : onOverlayClick}
          onMouseMove={drawingTool === 'trend' && pendingTrend ? (event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            setCursor({ x: event.clientX - bounds.left, y: event.clientY - bounds.top })
          } : undefined}
          onMouseLeave={() => setCursor(null)}
        >
          <svg className="h-full w-full overflow-visible">
            {trendSegments.map((segment) => (
              <g key={segment.id}>
                <line x1={segment.start.x} y1={segment.start.y} x2={segment.end.x} y2={segment.end.y} stroke={CHART_COLORS.trend} strokeWidth="2" />
                <circle cx={segment.start.x} cy={segment.start.y} r={3} fill={CHART_COLORS.trend} />
                <circle cx={segment.end.x} cy={segment.end.y} r={3} fill={CHART_COLORS.trend} />
              </g>
            ))}
            {pendingProjected ? (
              <>
                {cursor ? <line x1={pendingProjected.x} y1={pendingProjected.y} x2={cursor.x} y2={cursor.y} stroke={CHART_COLORS.trend} strokeWidth="1.5" strokeDasharray="5 4" /> : null}
                <circle cx={pendingProjected.x} cy={pendingProjected.y} r={4} fill={CHART_COLORS.sma20} />
              </>
            ) : null}
          </svg>
        </div>

        {drawingTool !== 'none' ? (
          <div className="pointer-events-none absolute bottom-10 left-1/2 z-30 -translate-x-1/2 rounded-full border border-white/10 bg-[#0b1526]/95 px-3 py-1 text-[10px] text-text-secondary">
            {drawingTool === 'horizontal' ? 'Click to place a price level' : pendingTrend ? 'Click the end point' : 'Click the start point'} · Esc to cancel
          </div>
        ) : null}

        {chartBars.length === 0 ? (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#050b14]/92 px-6 text-center text-sm">
            {loadingBars ? (
              <span className="flex items-center gap-2 text-text-secondary"><Loader2 className="h-4 w-4 animate-spin" /> Loading {normalizedTicker} {timeframe} bars…</span>
            ) : error ? (
              <>
                <span className="text-bearish">{error}</span>
                <button type="button" onClick={() => void loadBars()} className="rounded-md border border-white/15 px-3 py-1 text-[11px] text-white hover:border-white/30">Retry</button>
              </>
            ) : showEmpty ? (
              <span className="text-text-muted">No price data for {normalizedTicker} in this range.</span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Indicator panes */}
      {chartBars.length > 0 && indicators.rsiPanel ? (
        <IndicatorPane
          mainChart={chart}
          timeline={timeline}
          series={rsiSeries}
          levels={RSI_LEVELS}
          fixedRange={RSI_RANGE}
          height={110}
          legend={(
            <>
              <span className="text-text-muted">RSI 14</span>
              <span style={{ color: rsiTone }}>{latestRsi != null ? latestRsi.toFixed(1) : '--'}</span>
              {latestRsi != null && (latestRsi > 70 || latestRsi < 30) ? <span style={{ color: rsiTone }}>{latestRsi > 70 ? 'Overbought' : 'Oversold'}</span> : null}
            </>
          )}
        />
      ) : null}
      {chartBars.length > 0 && indicators.macdPanel ? (
        <IndicatorPane
          mainChart={chart}
          timeline={timeline}
          series={macdSeries}
          height={130}
          precision={3}
          legend={(
            <>
              <span className="text-text-muted">MACD 12 26 9</span>
              <LegendValue label="MACD" value={latestMacd.line?.toFixed(3) ?? '--'} color={CHART_COLORS.macd} />
              <LegendValue label="Signal" value={latestMacd.signal?.toFixed(3) ?? '--'} color={CHART_COLORS.macdSignal} />
              <LegendValue label="Hist" value={latestMacd.histogram?.toFixed(3) ?? '--'} color={(latestMacd.histogram ?? 0) >= 0 ? CHART_COLORS.up : CHART_COLORS.down} />
            </>
          )}
        />
      ) : null}
      {garch && garch.series.length > 0 ? (
        <IndicatorPane
          mainChart={chart}
          timeline={timeline}
          series={garchSeries}
          levels={garchLevels}
          height={110}
          legend={(
            <>
              <span className="text-text-muted">GARCH(1,1) σ ann. %</span>
              <span style={{ color: CHART_COLORS.garch }}>{garch.latestPct != null ? `${garch.latestPct.toFixed(1)}%` : '--'}</span>
              <span className="text-text-muted">long-run {garch.longRunPct.toFixed(1)}% · {garch.regime ?? '--'}</span>
            </>
          )}
        />
      ) : null}
    </div>
  )
}
