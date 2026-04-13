'use client'

import { useState, useEffect, useCallback } from 'react'
import { X, Loader2 } from 'lucide-react'
import {
  BarChart, Bar, LineChart, Line,
  XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine,
} from 'recharts'
import type { Article, Signal, AnalysisData } from '@/lib/api'
import { formatPrice, formatRelativeTime, scoreColor, scoreBgColor, changeColor } from '@/lib/utils'

// ── Local types ───────────────────────────────────────────────────────────────

interface BacktestResultData {
  strategy: string
  totalReturn: number
  cagr: number
  sharpeRatio: number
  maxDrawdown: number
  winRate: number
  profitFactor: number
  totalTrades: number
  winningTrades: number
  losingTrades: number
  finalCapital: number
  initialCapital: number
  error?: string
}

interface MonteCarloResultData {
  ticker: string
  currentPrice: number
  expectedEndPrice: number
  endPricePercentiles: { p5: number; p25: number; p50: number; p75: number; p95: number }
  error?: string
}

type Tab = 'news' | 'sentiment' | 'technical' | 'quant'

// ── Helpers ───────────────────────────────────────────────────────────────────

function articleSentimentStyle(label?: string | null, score?: number | null): string {
  const l = label?.toUpperCase()
  if (l === 'BULLISH' || (l == null && (score ?? 0) > 0.1))
    return 'bg-bullish/15 text-bullish border border-bullish/30'
  if (l === 'BEARISH' || (l == null && (score ?? 0) < -0.1))
    return 'bg-bearish/15 text-bearish border border-bearish/30'
  return 'bg-text-muted/10 text-text-muted border border-border'
}

function articleSentimentLabel(label?: string | null, score?: number | null): string {
  const l = label?.toUpperCase()
  if (l === 'BULLISH' || (l == null && (score ?? 0) > 0.1)) return 'BULLISH'
  if (l === 'BEARISH' || (l == null && (score ?? 0) < -0.1)) return 'BEARISH'
  return 'NEUTRAL'
}

function scoreToLabel(score: number): string {
  if (score >= 80) return 'STRONG BUY'
  if (score >= 65) return 'BUY'
  if (score >= 45) return 'NEUTRAL'
  if (score >= 35) return 'SELL'
  return 'STRONG SELL'
}

function Spinner() {
  return (
    <div className="flex items-center justify-center py-12">
      <Loader2 size={20} className="animate-spin text-text-muted" />
    </div>
  )
}

// ── News Tab ──────────────────────────────────────────────────────────────────

function NewsTab({ ticker }: { ticker: string }) {
  const [articles, setArticles] = useState<Article[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)
    fetch(`/api/news?ticker=${encodeURIComponent(ticker)}`)
      .then(r => r.json())
      .then((data: unknown) => {
        if (Array.isArray(data)) setArticles(data as Article[])
        else if (data && typeof data === 'object' && 'articles' in data)
          setArticles((data as { articles: Article[] }).articles ?? [])
        else setArticles([])
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load news'))
      .finally(() => setLoading(false))
  }, [ticker])

  if (loading) return <Spinner />
  if (error) return <p className="text-xs text-bearish py-8 text-center">{error}</p>
  if (!articles.length)
    return <p className="text-xs text-text-muted text-center py-12">No articles found for {ticker}</p>

  return (
    <div className="space-y-2">
      {articles.map(a => (
        <a
          key={a.id}
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block bg-bg-tertiary border border-border rounded-lg px-4 py-3 hover:border-accent/40 transition-colors"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium text-text-primary leading-snug flex-1">{a.title}</p>
            <span className={`flex-shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded ${articleSentimentStyle(a.sentimentLabel, a.sentimentScore)}`}>
              {articleSentimentLabel(a.sentimentLabel, a.sentimentScore)}
            </span>
          </div>
          {a.summary && (
            <p className="text-[11px] text-text-muted mt-1.5 leading-relaxed line-clamp-2">{a.summary}</p>
          )}
          <div className="flex items-center gap-2 mt-2 text-[10px] text-text-muted">
            <span>{a.sourceName}</span>
            <span>·</span>
            <span>{formatRelativeTime(a.publishedAt)}</span>
          </div>
        </a>
      ))}
    </div>
  )
}

// ── Sentiment Tab ─────────────────────────────────────────────────────────────

function SentimentTab({ ticker }: { ticker: string }) {
  const [signals, setSignals] = useState<Signal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)
    fetch(`/api/signals?ticker=${encodeURIComponent(ticker)}&limit=20`)
      .then(r => r.json())
      .then((data: unknown) => {
        if (Array.isArray(data)) setSignals(data as Signal[])
        else if (data && typeof data === 'object' && 'signals' in data)
          setSignals((data as { signals: Signal[] }).signals ?? [])
        else setSignals([])
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load signals'))
      .finally(() => setLoading(false))
  }, [ticker])

  if (loading) return <Spinner />
  if (error) return <p className="text-xs text-bearish py-8 text-center">{error}</p>
  if (!signals.length)
    return <p className="text-xs text-text-muted text-center py-12">No signals found for {ticker}</p>

  const avgScore = Math.round(signals.reduce((s, sig) => s + sig.score, 0) / signals.length)
  const label = scoreToLabel(avgScore)

  const chartData = signals
    .slice()
    .sort((a, b) => new Date(a.generatedAt).getTime() - new Date(b.generatedAt).getTime())
    .slice(-15)
    .map(s => ({ date: s.generatedAt.slice(0, 10).slice(5), score: s.score }))

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 bg-bg-tertiary rounded-lg p-4">
        <div className={`text-5xl font-black tabular-nums ${scoreColor(avgScore)}`}>{avgScore}</div>
        <div>
          <div className={`text-sm font-bold ${scoreColor(avgScore)}`}>{label}</div>
          <div className="text-[11px] text-text-muted mt-0.5">avg of {signals.length} signals</div>
        </div>
      </div>

      {chartData.length > 1 && (
        <div className="bg-bg-tertiary rounded-lg p-3">
          <p className="text-[10px] text-text-muted mb-2 uppercase tracking-wide">Signal History</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#6b7280' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 9, fill: '#6b7280' }} />
              <Tooltip
                contentStyle={{ background: '#1a1f2e', border: '1px solid #2d3748', borderRadius: 6, fontSize: 11 }}
                labelStyle={{ color: '#9ca3af' }}
              />
              <ReferenceLine y={65} stroke="#22c55e" strokeDasharray="3 3" strokeOpacity={0.4} />
              <ReferenceLine y={35} stroke="#ef4444" strokeDasharray="3 3" strokeOpacity={0.4} />
              <Bar dataKey="score" fill="#6366f1" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="space-y-1">
        {signals.map(s => (
          <div key={s.id} className="flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-bg-tertiary transition-colors">
            <span className={`flex-shrink-0 text-[10px] font-bold tabular-nums px-2 py-0.5 rounded ${scoreBgColor(s.score)}`}>
              {s.score}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-text-primary truncate">{s.headline}</p>
              <p className="text-[10px] text-text-muted mt-0.5">{formatRelativeTime(s.generatedAt)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Technical Tab ─────────────────────────────────────────────────────────────

function TechnicalTab({ ticker }: { ticker: string }) {
  const [data, setData] = useState<AnalysisData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)
    fetch(`/api/analysis/${encodeURIComponent(ticker)}`)
      .then(r => r.json())
      .then((d: AnalysisData) => setData(d))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load analysis'))
      .finally(() => setLoading(false))
  }, [ticker])

  if (loading) return <Spinner />
  if (error) return <p className="text-xs text-bearish py-8 text-center">{error}</p>
  if (!data) return null

  const { technical: t, priceHistory, quote } = data
  const rsi = t?.rsi14
  const rsiZone = rsi < 30 ? 'OVERSOLD' : rsi > 70 ? 'OVERBOUGHT' : 'NEUTRAL'
  const rsiColor = rsi < 30 ? 'text-bullish' : rsi > 70 ? 'text-bearish' : 'text-caution'
  const rsiPct = Math.min(99, Math.max(1, rsi ?? 50))

  const chartData = priceHistory.slice(-30).map(p => ({
    date: p.date.slice(5, 10),
    close: p.close,
  }))

  const currentPrice = quote?.price ?? 0

  return (
    <div className="space-y-4">
      {/* RSI Gauge */}
      <div className="bg-bg-tertiary rounded-lg p-4">
        <p className="text-[10px] text-text-muted uppercase tracking-wide mb-3">RSI (14)</p>
        <div className="relative h-3 rounded-full overflow-hidden">
          <div className="absolute inset-0 left-0 w-[30%] bg-bullish/30 rounded-l-full" />
          <div className="absolute inset-0 left-[30%] w-[40%] bg-caution/30" />
          <div className="absolute inset-0 left-[70%] w-[30%] bg-bearish/30 rounded-r-full" />
          {/* eslint-disable-next-line react/forbid-dom-props */}
          <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow-md" style={{ left: `${rsiPct}%` }} />
        </div>
        <div className="flex justify-between mt-1.5 text-[9px] text-text-muted">
          <span>0 · Oversold</span><span>30</span><span>70</span><span>Overbought · 100</span>
        </div>
        <div className="flex items-center justify-between mt-2">
          <span className={`text-xl font-black tabular-nums ${rsiColor}`}>{rsi?.toFixed(1) ?? '0.0'}</span>
          <span className={`text-xs font-semibold ${rsiColor}`}>{rsiZone}</span>
        </div>
      </div>

      {/* MACD */}
      <div className="bg-bg-tertiary rounded-lg p-4 grid grid-cols-3 gap-3">
        <div>
          <p className="text-[10px] text-text-muted mb-1">MACD Line</p>
          <p className={`text-sm font-semibold tabular-nums ${changeColor(t?.macdLine ?? 0)}`}>{t?.macdLine?.toFixed(3) ?? '0.000'}</p>
        </div>
        <div>
          <p className="text-[10px] text-text-muted mb-1">Signal</p>
          <p className={`text-sm font-semibold tabular-nums ${changeColor(t?.macdSignal ?? 0)}`}>{t?.macdSignal?.toFixed(3) ?? '0.000'}</p>
        </div>
        <div>
          <p className="text-[10px] text-text-muted mb-1">Histogram</p>
          <p className={`text-sm font-semibold tabular-nums ${changeColor(t?.macdHistogram ?? 0)}`}>{t?.macdHistogram?.toFixed(3) ?? '0.000'}</p>
        </div>
      </div>

      {/* Moving Averages */}
      <div className="bg-bg-tertiary rounded-lg p-4 grid grid-cols-2 gap-3">
        {[
          { label: 'SMA 20', val: t?.sma20 },
          { label: 'SMA 50', val: t?.sma50 },
        ].map(({ label, val }) => (
          <div key={label}>
            <p className="text-[10px] text-text-muted mb-1">{label}</p>
            <p className="text-sm font-semibold tabular-nums text-text-primary">{formatPrice(val)}</p>
            {currentPrice > 0 && val && (
              <p className={`text-[10px] tabular-nums mt-0.5 ${currentPrice >= val ? 'text-bullish' : 'text-bearish'}`}>
                {currentPrice >= val ? 'Price above ▲' : 'Price below ▼'}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Bollinger Bands */}
      <div className="bg-bg-tertiary rounded-lg p-4 grid grid-cols-3 gap-3">
        {[
          { label: 'Upper', val: t?.bollingerUpper },
          { label: 'Middle', val: t?.bollingerMiddle },
          { label: 'Lower', val: t?.bollingerLower },
        ].map(({ label, val }) => (
          <div key={label}>
            <p className="text-[10px] text-text-muted mb-1">BB {label}</p>
            <p className="text-sm font-semibold tabular-nums text-text-primary">{formatPrice(val)}</p>
          </div>
        ))}
      </div>

      {/* Price History Chart */}
      {chartData.length > 1 && (
        <div className="bg-bg-tertiary rounded-lg p-3">
          <p className="text-[10px] text-text-muted mb-2 uppercase tracking-wide">30-Day Price</p>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData} margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
              <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#6b7280' }} interval="preserveStartEnd" />
              <YAxis
                domain={['auto', 'auto']}
                tick={{ fontSize: 9, fill: '#6b7280' }}
                tickFormatter={v => `$${(v as number).toFixed(0)}`}
              />
              <Tooltip
                contentStyle={{ background: '#1a1f2e', border: '1px solid #2d3748', borderRadius: 6, fontSize: 11 }}
                formatter={(v: number) => [formatPrice(v), 'Close']}
              />
              <Line type="monotone" dataKey="close" stroke="#6366f1" strokeWidth={1.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

// ── Quant Tab ─────────────────────────────────────────────────────────────────

function QuantTab({ ticker }: { ticker: string }) {
  const today = new Date().toISOString().slice(0, 10)
  const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const [btStrategy, setBtStrategy] = useState<'signal_follow' | 'ma_cross' | 'rsi_reversion'>('signal_follow')
  const [btStart, setBtStart] = useState(oneYearAgo)
  const [btEnd, setBtEnd] = useState(today)
  const [btCapital, setBtCapital] = useState('100000')
  const [btLoading, setBtLoading] = useState(false)
  const [btResult, setBtResult] = useState<BacktestResultData | null>(null)
  const [btError, setBtError] = useState<string | null>(null)

  const [mcDays, setMcDays] = useState('30')
  const [mcLoading, setMcLoading] = useState(false)
  const [mcResult, setMcResult] = useState<MonteCarloResultData | null>(null)
  const [mcError, setMcError] = useState<string | null>(null)

  const runBacktest = async () => {
    setBtLoading(true)
    setBtError(null)
    setBtResult(null)
    try {
      const res = await fetch('/api/quant/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticker,
          strategy: btStrategy,
          startDate: btStart,
          endDate: btEnd,
          initialCapital: parseFloat(btCapital) || 100000,
        }),
      })
      const data = await res.json() as BacktestResultData
      if (data.error) throw new Error(data.error)
      setBtResult(data)
    } catch (err) {
      setBtError(err instanceof Error ? err.message : 'Backtest failed')
    } finally {
      setBtLoading(false)
    }
  }

  const runMonteCarlo = async () => {
    setMcLoading(true)
    setMcError(null)
    setMcResult(null)
    try {
      const res = await fetch('/api/quant/montecarlo/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker, days: parseInt(mcDays) || 30 }),
      })
      const data = await res.json() as MonteCarloResultData
      if (data.error) throw new Error(data.error)
      setMcResult(data)
    } catch (err) {
      setMcError(err instanceof Error ? err.message : 'Simulation failed')
    } finally {
      setMcLoading(false)
    }
  }

  const inputClass = 'w-full bg-bg-tertiary border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent transition-colors'

  return (
    <div className="space-y-5">
      {/* Backtest */}
      <div className="bg-bg-tertiary rounded-lg p-4">
        <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wide mb-3">Mini Backtest</p>
        <div className="grid grid-cols-2 gap-2 mb-2">
          <div>
            <label className="block text-[10px] text-text-muted mb-1">Strategy</label>
            <select
              value={btStrategy}
              onChange={e => setBtStrategy(e.target.value as typeof btStrategy)}
              className={inputClass}
            >
              <option value="signal_follow">Signal Follow</option>
              <option value="ma_cross">MA Crossover</option>
              <option value="rsi_reversion">RSI Reversion</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-text-muted mb-1">Initial Capital</label>
            <input type="number" value={btCapital} onChange={e => setBtCapital(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[10px] text-text-muted mb-1">Start Date</label>
            <input type="date" value={btStart} onChange={e => setBtStart(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[10px] text-text-muted mb-1">End Date</label>
            <input type="date" value={btEnd} onChange={e => setBtEnd(e.target.value)} className={inputClass} />
          </div>
        </div>
        <button
          onClick={runBacktest}
          disabled={btLoading}
          className="w-full py-2 text-xs font-semibold text-white bg-accent hover:bg-accent/90 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {btLoading ? <Loader2 size={12} className="animate-spin mx-auto" /> : 'Run Backtest'}
        </button>
        {btError && <p className="text-[11px] text-bearish mt-2">{btError}</p>}
        {btResult && (
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[
              { label: 'Total Return', val: `${((btResult.totalReturn ?? 0) * 100).toFixed(1)}%`, color: changeColor(btResult.totalReturn) },
              { label: 'Sharpe', val: (btResult.sharpeRatio ?? 0).toFixed(2), color: 'text-text-primary' },
              { label: 'Max DD', val: `${((btResult.maxDrawdown ?? 0) * 100).toFixed(1)}%`, color: 'text-bearish' },
              { label: 'Win Rate', val: `${((btResult.winRate ?? 0) * 100).toFixed(0)}%`, color: changeColor((btResult.winRate ?? 0) - 0.5) },
              { label: 'Trades', val: String(btResult.totalTrades ?? 0), color: 'text-text-primary' },
              { label: 'CAGR', val: `${((btResult.cagr ?? 0) * 100).toFixed(1)}%`, color: changeColor(btResult.cagr) },
            ].map(({ label, val, color }) => (
              <div key={label} className="bg-bg-secondary rounded p-2 text-center">
                <div className="text-[9px] text-text-muted">{label}</div>
                <div className={`text-xs font-bold tabular-nums mt-0.5 ${color}`}>{val}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Monte Carlo */}
      <div className="bg-bg-tertiary rounded-lg p-4">
        <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wide mb-3">Monte Carlo Simulation</p>
        <div className="flex gap-2 mb-2">
          <div className="flex-1">
            <label className="block text-[10px] text-text-muted mb-1">Simulation Days</label>
            <input type="number" value={mcDays} onChange={e => setMcDays(e.target.value)} min="1" max="365" className={inputClass} />
          </div>
        </div>
        <button
          onClick={runMonteCarlo}
          disabled={mcLoading}
          className="w-full py-2 text-xs font-semibold text-white bg-accent hover:bg-accent/90 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {mcLoading ? <Loader2 size={12} className="animate-spin mx-auto" /> : 'Run Simulation'}
        </button>
        {mcError && <p className="text-[11px] text-bearish mt-2">{mcError}</p>}
        {mcResult && (
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'P5 (Bear)', val: formatPrice(mcResult.endPricePercentiles.p5), color: 'text-bearish' },
                { label: 'P50 (Base)', val: formatPrice(mcResult.endPricePercentiles.p50), color: 'text-text-primary' },
                { label: 'P95 (Bull)', val: formatPrice(mcResult.endPricePercentiles.p95), color: 'text-bullish' },
              ].map(({ label, val, color }) => (
                <div key={label} className="bg-bg-secondary rounded p-2 text-center">
                  <div className="text-[9px] text-text-muted">{label}</div>
                  <div className={`text-xs font-bold tabular-nums mt-0.5 ${color}`}>{val}</div>
                </div>
              ))}
            </div>
            <div className="bg-bg-secondary rounded p-2 text-center">
              <span className="text-[10px] text-text-muted">Expected: </span>
              <span className="text-xs font-bold tabular-nums text-text-primary">{formatPrice(mcResult.expectedEndPrice)}</span>
              <span className="text-[10px] text-text-muted ml-2">from </span>
              <span className="text-xs tabular-nums text-text-secondary">{formatPrice(mcResult.currentPrice)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Main Modal ────────────────────────────────────────────────────────────────

const TABS: { id: Tab; label: string }[] = [
  { id: 'news', label: 'News' },
  { id: 'sentiment', label: 'Sentiment' },
  { id: 'technical', label: 'Technical' },
  { id: 'quant', label: 'Quant' },
]

interface Props {
  ticker: string
  name?: string
  onClose: () => void
}

export function DeepResearchModal({ ticker, name, onClose }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('news')

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() },
    [onClose],
  )

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-bg-secondary border border-border rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-base font-black text-accent">{ticker}</span>
            {name && <span className="text-sm text-text-secondary">{name}</span>}
            <span className="text-[10px] text-text-muted bg-bg-tertiary border border-border px-2 py-0.5 rounded">
              Deep Research
            </span>
          </div>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-border flex-shrink-0 px-5">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-3 text-xs font-medium transition-colors border-b-2 -mb-px ${
                activeTab === tab.id
                  ? 'border-accent text-text-primary'
                  : 'border-transparent text-text-muted hover:text-text-secondary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'news' && <NewsTab ticker={ticker} />}
          {activeTab === 'sentiment' && <SentimentTab ticker={ticker} />}
          {activeTab === 'technical' && <TechnicalTab ticker={ticker} />}
          {activeTab === 'quant' && <QuantTab ticker={ticker} />}
        </div>
      </div>
    </div>
  )
}
