'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { cn } from '@/lib/utils'
import { ProMarketChart } from '@/components/chart/pro-market-chart'
import { WidgetWindow } from '@/components/dashboard/WidgetWindow'
import { useWorkspace } from '@/lib/contexts/WorkspaceContext'
import { BacktestWindow } from '@/components/windows/BacktestWindow'
import {
  getPortfolioRisk,
  getGarch,
  getKalman,
  runQuantBacktest,
  type RiskMetrics,
  type GarchResult,
  type KalmanResult,
} from '@/lib/api'
import {
  Activity,
  BarChart3,
  Binary,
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

const TRADER_KEY = process.env.NEXT_PUBLIC_TRADER_KEY || 'your_secure_trader_key_here'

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
  if (!forecast?.length || !Number.isFinite(currentPrice) || currentPrice <= 0) return null

  const width = 320
  const height = 130
  const pad = 12
  const baseSeries = [currentPrice, ...forecast]
  const upperSeries = upper && upper.length === forecast.length ? [currentPrice, ...upper] : undefined
  const lowerSeries = lower && lower.length === forecast.length ? [currentPrice, ...lower] : undefined
  const allValues = [...baseSeries, ...(upperSeries || []), ...(lowerSeries || [])].filter((value) => Number.isFinite(value))
  const minValue = Math.min(...allValues)
  const maxValue = Math.max(...allValues)
  const span = Math.max(maxValue - minValue, 1e-6)
  const scaledMin = minValue - span * 0.08
  const scaledMax = maxValue + span * 0.08
  const total = baseSeries.length
  const px = (index: number) => pad + (index * (width - pad * 2)) / Math.max(total - 1, 1)
  const py = (value: number) => height - pad - ((value - scaledMin) / (scaledMax - scaledMin)) * (height - pad * 2)
  const pathFrom = (values: number[]) => values.map((value, index) => `${index === 0 ? 'M' : 'L'} ${px(index).toFixed(2)} ${py(value).toFixed(2)}`).join(' ')
  const forecastPath = pathFrom(baseSeries)
  const upperPath = upperSeries ? pathFrom(upperSeries) : ''
  const lowerPath = lowerSeries ? pathFrom(lowerSeries) : ''
  const bandPath = upperSeries && lowerSeries
    ? `${upperPath} ${[...lowerSeries].reverse().map((value, reverseIndex) => {
        const index = lowerSeries.length - 1 - reverseIndex
        return `L ${px(index).toFixed(2)} ${py(value).toFixed(2)}`
      }).join(' ')} Z`
    : ''
  const currentY = py(currentPrice)

  return (
    <div className="bg-bg-base/60 border border-white/10 rounded p-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[8px] text-text-muted uppercase tracking-widest">{label}</span>
        <span className="text-[8px] font-mono text-text-secondary">Now ${currentPrice.toFixed(2)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-28">
        <line x1={pad} y1={currentY} x2={width - pad} y2={currentY} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" />
        {bandPath ? <path d={bandPath} fill="rgba(79,110,247,0.10)" /> : null}
        {upperPath ? <path d={upperPath} fill="none" stroke="rgba(79,110,247,0.45)" strokeDasharray="4 4" strokeWidth="1" /> : null}
        {lowerPath ? <path d={lowerPath} fill="none" stroke="rgba(79,110,247,0.45)" strokeDasharray="4 4" strokeWidth="1" /> : null}
        <path d={forecastPath} fill="none" stroke={lineColor} strokeWidth="2.25" />
      </svg>
    </div>
  )
}

function QuantMarketCanvasModule({ ticker }: { ticker: string | null }) {
  const [symbol, setSymbol] = useState((ticker || 'SPY').toUpperCase())

  useEffect(() => {
    if (!ticker) {
      return
    }
    setSymbol(ticker.toUpperCase())
  }, [ticker])

  return (
    <div className="h-full overflow-auto bg-[radial-gradient(circle_at_top,rgba(45,212,191,0.12),transparent_42%),linear-gradient(180deg,rgba(255,255,255,0.02),rgba(255,255,255,0))] p-4 font-mono">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-bg-elevated/75 px-4 py-3 backdrop-blur">
        <div>
          <div className="text-[10px] uppercase tracking-[0.24em] text-text-muted">Quant workspace</div>
          <div className="mt-1 text-sm text-text-secondary">Robinhood-Legend-style market canvas with scale drawer, indicators, quant overlays, and drawing tools.</div>
        </div>
        <input
          className="w-32 rounded-full border border-white/10 bg-bg-primary px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-white outline-none"
          value={symbol}
          onChange={(event) => setSymbol(event.target.value.toUpperCase())}
        />
      </div>

      <ProMarketChart ticker={symbol} mode="quant" initialTimeframe="1D" />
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
          <StatRow label="Current Vol" value={`${((data.annualizedVol || 0) * 100).toFixed(1)}%`} color="text-accent" />
          <StatRow label="Long Run Vol" value={`${((data.longRunVol || 0) * 100).toFixed(1)}%`} />
          <StatRow label="Regime" value={data.regime} color={data.regime === 'HIGH' ? 'text-bearish' : 'text-bullish'} />
          <StatRow label="1D Forecast" value={`${((data.forecastNextDay || 0) * 100).toFixed(2)}%`} />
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
  { id: 'backtest-lab', name: 'Backtest Lab', icon: HistoryIcon, description: 'Institutional strategy simulation', component: BacktestWindow },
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
