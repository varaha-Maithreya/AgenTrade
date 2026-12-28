'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
  runQuantBacktest,
  getQuantBacktestResults,
  downloadPriceHistory,
  priceHistoryCsvUrl,
  type QuantBacktestResult,
  type QuantBacktestStrategy,
  type PeriodMetrics,
} from '@/lib/api'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Legend,
} from 'recharts'
import { Loader2, TrendingUp, TrendingDown, History, Play, Database, Calendar, Download, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Props {
  initialTicker?: string
}

const STRATEGY_LABELS: Record<QuantBacktestStrategy, string> = {
  ma_cross: 'Moving Average Cross (20/50)',
  rsi_reversion: 'RSI Mean Reversion',
  signal_follow: 'News Signal Follow',
  buy_and_hold: 'Buy & Hold',
}

const SERIES_COLORS = ['#4f6ef7', '#a3a8bd', '#f5a524']

const yearsAgo = (n: number) => {
  const d = new Date()
  d.setFullYear(d.getFullYear() - n)
  return d.toISOString().split('T')[0]
}

const pct = (v: number | null | undefined, digits = 2) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}%`)
const num = (v: number | null | undefined, digits = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(digits))

export function BacktestWindow({ initialTicker }: Props) {
  const [ticker, setTicker] = useState(initialTicker || 'SPY')
  const [strategy, setStrategy] = useState<QuantBacktestStrategy>('ma_cross')
  const [startDate, setStartDate] = useState(yearsAgo(10))
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0])
  const [capital, setCapital] = useState(10000)
  const [slippageBps, setSlippageBps] = useState(5)
  const [commission, setCommission] = useState(0)
  const [allocationPct, setAllocationPct] = useState(100)
  const [stopLossPct, setStopLossPct] = useState(0)

  const [result, setResult] = useState<QuantBacktestResult | null>(null)
  const [runs, setRuns] = useState<QuantBacktestResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [historyYears, setHistoryYears] = useState(10)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyStatus, setHistoryStatus] = useState<{ ok: boolean; text: string } | null>(null)

  const loadRuns = async () => {
    try {
      setRuns(await getQuantBacktestResults({ limit: 10 }))
    } catch (err) {
      console.error('Failed to load backtest history', err)
    }
  }

  useEffect(() => {
    loadRuns()
  }, [])

  const downloadHistory = async () => {
    if (!ticker || historyLoading) return
    setHistoryLoading(true)
    setHistoryStatus(null)
    try {
      const t = ticker.toUpperCase()
      const res = await downloadPriceHistory(t, historyYears)
      // Also make sure the index benchmark has the same span
      if (t !== 'SPY') await downloadPriceHistory('SPY', historyYears).catch(() => null)
      setHistoryStatus({ ok: true, text: `${res.stored} days of ${res.ticker} stored (${res.from} to ${res.to}, from ${res.source}).` })
    } catch (err: any) {
      setHistoryStatus({ ok: false, text: err?.message || 'History download failed' })
    } finally {
      setHistoryLoading(false)
    }
  }

  const runBacktest = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await runQuantBacktest({
        ticker: ticker.toUpperCase(),
        strategy,
        startDate,
        endDate,
        initialCapital: capital,
        slippage: slippageBps / 10000,
        spread: 0.0002,
        commission,
        allocation: allocationPct / 100,
        stopLossPct: stopLossPct > 0 ? stopLossPct / 100 : undefined,
      })
      setResult(data)
      loadRuns()
    } catch (err: any) {
      setError(err.message || 'Backtest failed')
    } finally {
      setLoading(false)
    }
  }

  // Strategy and benchmark curves merged by date for one chart
  const chart = useMemo(() => {
    if (!result?.equityCurve?.length) return { data: [], series: [] as { key: string; label: string }[] }
    const series = [
      { key: 'strategy', label: STRATEGY_LABELS[result.strategy as QuantBacktestStrategy] ?? result.strategy },
      ...(result.benchmarks ?? []).map((b, i) => ({ key: `bench${i}`, label: b.label })),
    ]
    const rows = new Map<string, Record<string, number | string>>()
    const add = (key: string, points: { date: string; equity: number }[]) => {
      for (const p of points) {
        const row = rows.get(p.date) ?? { date: p.date }
        row[key] = p.equity
        rows.set(p.date, row)
      }
    }
    add('strategy', result.equityCurve)
    ;(result.benchmarks ?? []).forEach((b, i) => add(`bench${i}`, b.equityCurve))
    return { data: [...rows.values()].sort((a, b) => String(a.date).localeCompare(String(b.date))), series }
  }, [result])

  const comparison: { label: string; m: PeriodMetrics }[] = result
    ? [
        { label: 'This strategy', m: { totalReturn: result.totalReturn, cagr: result.cagr, sharpeRatio: result.sharpeRatio ?? 0, maxDrawdown: result.maxDrawdown, volatility: result.volatility ?? 0 } },
        ...(result.benchmarks ?? []).map(b => ({ label: b.label, m: b })),
      ]
    : []

  return (
    <div className="flex h-full bg-bg-base overflow-hidden font-mono text-text-primary">
      {/* Configuration Sidebar */}
      <div className="w-72 flex flex-col border-r border-white/5 bg-bg-card/20 p-4 space-y-5 shrink-0 overflow-y-auto custom-scrollbar">
        <div>
          <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-accent mb-4 flex items-center gap-2">
            <Play size={12} /> Strategy Config
          </h2>
          <div className="space-y-4">
            <Field label="Asset Ticker">
              <input
                value={ticker}
                onChange={e => setTicker(e.target.value.toUpperCase())}
                className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-xs outline-none focus:border-accent transition-colors"
              />
            </Field>
            <Field label="Execution Logic">
              <select
                value={strategy}
                onChange={e => setStrategy(e.target.value as QuantBacktestStrategy)}
                className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-xs outline-none focus:border-accent"
              >
                {(Object.keys(STRATEGY_LABELS) as QuantBacktestStrategy[]).map(s => (
                  <option key={s} value={s}>{STRATEGY_LABELS[s]}</option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={<><Calendar size={8} /> Start</>}>
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded-sm px-1 py-1 text-[10px] outline-none" />
              </Field>
              <Field label={<><Calendar size={8} /> End</>}>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded-sm px-1 py-1 text-[10px] outline-none" />
              </Field>
            </div>
            <Field label="Initial Capital (USD)">
              <NumberInput value={capital} onChange={setCapital} min={1} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Slippage (bps)"><NumberInput value={slippageBps} onChange={setSlippageBps} min={0} step={1} /></Field>
              <Field label="Commission ($)"><NumberInput value={commission} onChange={setCommission} min={0} step={0.5} /></Field>
              <Field label="Position size (%)"><NumberInput value={allocationPct} onChange={setAllocationPct} min={1} max={100} step={5} /></Field>
              <Field label="Stop loss (%)"><NumberInput value={stopLossPct} onChange={setStopLossPct} min={0} max={50} step={1} /></Field>
            </div>
          </div>
        </div>

        <button
          onClick={runBacktest}
          disabled={loading}
          className="w-full bg-accent hover:bg-accent/80 disabled:opacity-50 text-accent-foreground font-black py-2.5 px-3 rounded-md text-[10px] uppercase tracking-widest transition-all duration-300 active:scale-95 shadow-[0_0_15px_rgba(79,110,247,0.3)]"
        >
          {loading ? <Loader2 className="animate-spin mx-auto" size={14} /> : 'Execute Simulation'}
        </button>

        {/* Price history */}
        <div className="space-y-2 border-t border-white/5 pt-4">
          <h3 className="text-[9px] font-black uppercase tracking-widest text-text-disabled flex items-center gap-2">
            <Database size={12} /> Price History
          </h3>
          <div className="flex gap-2">
            <select
              value={historyYears}
              onChange={e => setHistoryYears(Number(e.target.value))}
              className="bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-[10px] outline-none focus:border-accent"
            >
              {[2, 5, 10, 20].map(y => <option key={y} value={y}>{y} years</option>)}
            </select>
            <button
              onClick={downloadHistory}
              disabled={historyLoading || !ticker}
              className="flex-1 bg-bg-tertiary border border-border hover:bg-bg-hover disabled:opacity-50 text-text-primary font-black py-1.5 px-2 rounded-md text-[9px] uppercase tracking-widest transition-colors"
            >
              {historyLoading ? <Loader2 className="animate-spin mx-auto text-accent" size={12} /> : 'Fetch history'}
            </button>
          </div>
          <a
            href={ticker ? priceHistoryCsvUrl(ticker) : undefined}
            download
            className="flex items-center justify-center gap-1.5 w-full border border-border hover:bg-bg-hover text-text-secondary font-black py-1.5 px-2 rounded-md text-[9px] uppercase tracking-widest transition-colors"
          >
            <Download size={11} /> Export {ticker || ''} CSV
          </a>
          {historyStatus && (
            <p className={cn('text-[9px] leading-snug', historyStatus.ok ? 'text-bullish' : 'text-bearish')}>{historyStatus.text}</p>
          )}
        </div>

        <div className="flex-1 min-h-32 overflow-hidden flex flex-col border-t border-white/5 pt-4">
          <h3 className="text-[9px] font-black uppercase tracking-widest text-text-disabled mb-3 flex items-center gap-2">
            <History size={12} /> Past Runs
          </h3>
          <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2">
            {runs.map((h, i) => (
              <div key={h.id ?? i} className="bg-black/20 p-2 border border-white/5 rounded-sm hover:border-white/10 transition-colors cursor-pointer" onClick={() => { setTicker(h.ticker); setResult(h) }}>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-[10px] font-black text-white">{h.ticker}</span>
                  <span className={cn('text-[9px] font-bold', Number(h.totalReturn) >= 0 ? 'text-bullish' : 'text-bearish')}>
                    {Number(h.totalReturn) >= 0 ? '+' : ''}{Number(h.totalReturn).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between text-[7px] text-text-muted uppercase">
                  <span>{String(h.strategy).replace(/_/g, ' ')}</span>
                  <span>{h.runAt ? new Date(h.runAt).toLocaleDateString() : ''}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Results Panel */}
      <div className="flex-1 flex flex-col overflow-hidden bg-[#05070a]">
        {error && (
          <div className="m-4 mb-0 flex items-start gap-2 border border-bearish/40 bg-bearish/10 text-bearish text-[10px] p-3 rounded-sm">
            <AlertTriangle size={12} className="shrink-0 mt-0.5" /> {error}
          </div>
        )}
        {!result && !loading ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center opacity-30 select-none">
            <Database size={48} className="mb-4" />
            <h2 className="text-sm font-black uppercase tracking-[0.3em]">Backtest Engine</h2>
            <p className="text-[10px] uppercase tracking-widest mt-2">Fetch 10+ years of history, then run a strategy against buy &amp; hold</p>
          </div>
        ) : loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4">
            <Loader2 className="w-8 h-8 text-accent animate-spin" />
            <span className="text-[10px] font-black text-accent uppercase tracking-[0.4em] animate-pulse">Simulating…</span>
          </div>
        ) : (
          <div className="flex-1 flex flex-col p-6 space-y-6 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-500">
            {(result!.warnings?.length ?? 0) > 0 && (
              <div className="border border-caution/40 bg-caution/10 text-caution text-[10px] p-3 rounded-sm space-y-1">
                {result!.warnings!.map((w, i) => <p key={i} className="flex gap-2"><AlertTriangle size={11} className="shrink-0 mt-0.5" />{w}</p>)}
              </div>
            )}

            {/* Header Metrics */}
            <div className="grid grid-cols-4 gap-4">
              <MetricBox label="Total Return" value={pct(result!.totalReturn)} trend={result!.totalReturn >= 0 ? 'up' : 'down'} />
              <MetricBox label="CAGR" value={pct(result!.cagr)} trend="none" />
              <MetricBox label="Sharpe Ratio" value={num(result!.sharpeRatio)} trend="none" />
              <MetricBox label="Max Drawdown" value={pct(result!.maxDrawdown)} trend="down" />
            </div>

            {/* Main Chart */}
            <div className="h-72 shrink-0 w-full bg-black/40 border border-white/5 rounded-sm p-4 pt-10 relative">
              <h3 className="absolute top-4 left-4 z-10 text-[10px] font-black uppercase tracking-widest text-text-muted">Equity Curve vs Buy &amp; Hold (USD)</h3>
              {chart.data.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[10px] text-text-muted uppercase tracking-widest">Run this backtest again to see its daily equity curve</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chart.data}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#202437" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 9, fill: '#7a8098' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={40}
                      tickFormatter={(v: string) => {
                        const date = new Date(`${v}T00:00:00Z`)
                        return Number.isNaN(date.getTime()) ? v : date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', year: '2-digit' })
                      }}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      orientation="right"
                      tick={{ fontSize: 9, fill: '#7a8098' }}
                      tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(v >= 100000 ? 0 : 1)}k` : `$${v.toFixed(0)}`)}
                      width={52}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f111b', border: '1px solid rgba(255,255,255,0.1)', fontSize: '10px' }}
                      labelStyle={{ color: '#7a8098' }}
                      formatter={(value: number, name: string) => [`$${Number(value).toLocaleString(undefined, { maximumFractionDigits: 0 })}`, name]}
                    />
                    <Legend wrapperStyle={{ fontSize: 9 }} />
                    <ReferenceLine y={result!.initialCapital} stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />
                    {chart.series.map((s, i) => (
                      <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={SERIES_COLORS[i % SERIES_COLORS.length]} strokeWidth={i === 0 ? 2 : 1.25} dot={false} connectNulls isAnimationActive={false} />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Strategy vs benchmarks */}
            {comparison.length > 1 && (
              <div>
                <h3 className="text-[10px] font-black uppercase tracking-widest text-white border-b border-white/10 pb-2 mb-2">Did it beat just holding?</h3>
                <table className="w-full text-left text-[10px]">
                  <thead>
                    <tr className="text-[8px] font-black text-text-disabled uppercase tracking-widest">
                      <th className="py-1.5"></th><th className="text-right">Return</th><th className="text-right">CAGR</th><th className="text-right">Sharpe</th><th className="text-right">Max DD</th><th className="text-right">Volatility</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {comparison.map((row, i) => (
                      <tr key={row.label} className={i === 0 ? 'text-white font-black' : 'text-text-secondary'}>
                        <td className="py-1.5">{row.label}</td>
                        <td className="text-right tabular-nums">{pct(row.m.totalReturn, 1)}</td>
                        <td className="text-right tabular-nums">{pct(row.m.cagr, 1)}</td>
                        <td className="text-right tabular-nums">{num(row.m.sharpeRatio)}</td>
                        <td className="text-right tabular-nums">{pct(row.m.maxDrawdown, 1)}</td>
                        <td className="text-right tabular-nums">{pct(row.m.volatility, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {result!.periods && (
              <div>
                <h3 className="text-[10px] font-black uppercase tracking-widest text-white border-b border-white/10 pb-2 mb-2">
                  Held-out check (split at {result!.periods.splitDate})
                </h3>
                <div className="grid grid-cols-2 gap-6">
                  <PeriodBox title="Earlier 70%" m={result!.periods.inSample} />
                  <PeriodBox title="Latest 30% (out of sample)" m={result!.periods.outOfSample} />
                </div>
                <p className="text-[9px] text-text-muted mt-2">If the latest period looks much worse than the earlier one, the earlier results were probably luck.</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-6">
              {/* Stats Grid */}
              <div className="space-y-4">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-white border-b border-white/10 pb-2">Execution Metrics</h3>
                <div className="grid grid-cols-2 gap-x-8 gap-y-3">
                  <StatItem label="Win Rate" value={pct(result!.winRate, 1)} />
                  <StatItem label="Profit Factor" value={num(result!.profitFactor)} />
                  <StatItem label="Total Trades" value={result!.totalTrades} />
                  <StatItem label="Avg Hold Time" value={`${result!.avgHoldDays ?? 0} Days`} />
                  <StatItem label="Winning Trades" value={result!.winningTrades} color="text-bullish" />
                  <StatItem label="Losing Trades" value={result!.losingTrades} color="text-bearish" />
                  {result!.exposurePct != null && <StatItem label="Time in Market" value={pct(result!.exposurePct, 0)} />}
                  {result!.assumptions && (
                    <StatItem label="Costs / fill" value={`${((result!.assumptions.slippage + result!.assumptions.spread / 2) * 10000).toFixed(1)} bps + $${result!.assumptions.commission}`} />
                  )}
                </div>
              </div>

              {/* Trade Ledger */}
              <div className="flex flex-col h-64">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-white border-b border-white/10 pb-2 mb-2">Trade Ledger</h3>
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-[8px] font-black text-text-disabled uppercase tracking-widest">
                        <th className="py-2">Exit Date</th>
                        <th className="py-2">Reason</th>
                        <th className="py-2 text-right">PnL%</th>
                        <th className="py-2 text-right">Gain</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(result?.trades ?? []).slice().reverse().map((t, i) => (
                        <tr key={i} className="text-[9px] hover:bg-white/5 transition-colors">
                          <td className="py-2 font-mono text-text-secondary">{t.exitDate ? new Date(t.exitDate).toLocaleDateString() : '—'}</td>
                          <td className="py-2 text-text-muted uppercase">{t.exitReason ?? ''}</td>
                          <td className={cn('py-2 text-right font-black', t.pnl >= 0 ? 'text-bullish' : 'text-bearish')}>
                            {(t.pnlPct * 100).toFixed(2)}%
                          </td>
                          <td className={cn('py-2 text-right font-mono', t.pnl >= 0 ? 'text-bullish' : 'text-bearish')}>
                            ${t.pnl.toFixed(0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Field({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-[8px] font-bold text-text-muted uppercase tracking-widest flex items-center gap-1">{label}</label>
      {children}
    </div>
  )
}

function NumberInput({ value, onChange, min, max, step }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={e => onChange(Number(e.target.value))}
      className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-xs outline-none focus:border-accent"
    />
  )
}

function PeriodBox({ title, m }: { title: string; m: PeriodMetrics }) {
  return (
    <div className="space-y-1">
      <p className="text-[8px] font-black text-text-muted uppercase tracking-widest">{title}</p>
      <StatItem label="Return" value={pct(m.totalReturn, 1)} />
      <StatItem label="CAGR" value={pct(m.cagr, 1)} />
      <StatItem label="Sharpe" value={num(m.sharpeRatio)} />
      <StatItem label="Max DD" value={pct(m.maxDrawdown, 1)} />
    </div>
  )
}

function MetricBox({ label, value, trend }: { label: string, value: string, trend: 'up' | 'down' | 'none' }) {
  return (
    <div className="bg-bg-card/40 border border-white/5 p-4 rounded-sm">
      <p className="text-[8px] font-black text-text-muted uppercase tracking-[0.2em] mb-1">{label}</p>
      <div className="flex items-center justify-between">
        <span className="text-lg font-black text-white tabular-nums tracking-tighter">{value}</span>
        {trend === 'up' && <TrendingUp size={16} className="text-bullish" />}
        {trend === 'down' && <TrendingDown size={16} className="text-bearish" />}
      </div>
    </div>
  )
}

function StatItem({ label, value, color = 'text-text-primary' }: { label: string, value: string | number, color?: string }) {
  return (
    <div className="flex justify-between items-center py-1">
      <span className="text-[9px] font-bold text-text-muted uppercase tracking-wider">{label}</span>
      <span className={cn('text-xs font-black font-mono', color)}>{value}</span>
    </div>
  )
}
