'use client'

import React, { useState, useEffect, useMemo } from 'react'
import { runQuantBacktest, getQuantBacktestResults, type QuantBacktestResult } from '@/lib/api'
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, ReferenceLine
} from 'recharts'
import { Loader2, TrendingUp, TrendingDown, History, Play, Database, Calendar } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Props {
  initialTicker?: string
}

export function BacktestWindow({ initialTicker }: Props) {
  const [ticker, setTicker] = useState(initialTicker || 'NVDA')
  const [strategy, setStrategy] = useState<'signal_follow' | 'ma_cross' | 'rsi_reversion'>('signal_follow')
  const [startDate, setStartDate] = useState('2024-01-01')
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0])
  const [capital, setCapital] = useState(100000)
  
  const [result, setResult] = useState<QuantBacktestResult | null>(null)
  const [history, setHistory] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [massiveLoading, setMassiveLoading] = useState(false)

  const loadMassiveHistory = async () => {
    if (!ticker || massiveLoading) return
    setMassiveLoading(true)
    try {
      const res = await fetch('/api/prices/massive-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: ticker })
      })
      const respData = await res.json()
      if (respData?.history && Array.isArray(respData.history)) {
        setHistory(respData.history)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setMassiveLoading(false)
    }
  }

  useEffect(() => {
    loadHistory()
  }, [])

  const loadHistory = async () => {
    try {
      const data = await getQuantBacktestResults({ limit: 10 })
      setHistory(data)
    } catch (err) {
      console.error('Failed to load backtest history', err)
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
        initialCapital: capital
      })
      setResult(data)
      loadHistory()
    } catch (err: any) {
      setError(err.message || 'Backtest failed')
    } finally {
      setLoading(false)
    }
  }

  const equityData = useMemo(() => {
    if (!result || !result.trades) return []
    let currentEquity = result.initialCapital
    const toDay = (raw: string) => String(raw ?? '').slice(0, 10)
    return [
      { date: toDay(result.startDate), equity: result.initialCapital, pnl: 0 },
      ...[...result.trades]
        .sort((a: any, b: any) => new Date(a.exitDate).getTime() - new Date(b.exitDate).getTime())
        .map((t: any) => {
        currentEquity += t.pnl
        return {
          date: toDay(t.exitDate),
          equity: currentEquity,
          pnl: t.pnl,
          pnlPct: t.pnlPct * 100
        }
      })
    ]
  }, [result])

  return (
    <div className="flex h-full bg-bg-base overflow-hidden font-mono text-text-primary">
      {/* Configuration Sidebar */}
      <div className="w-72 flex flex-col border-r border-white/5 bg-bg-card/20 p-4 space-y-6 shrink-0">
        <div>
          <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-accent mb-4 flex items-center gap-2">
            <Play size={12} /> Strategy Config
          </h2>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[8px] font-bold text-text-muted uppercase tracking-widest">Asset Ticker</label>
              <input 
                value={ticker} 
                onChange={e => setTicker(e.target.value.toUpperCase())}
                className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-xs outline-none focus:border-accent transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[8px] font-bold text-text-muted uppercase tracking-widest">Execution Logic</label>
              <select 
                value={strategy} 
                onChange={e => setStrategy(e.target.value as any)}
                className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-xs outline-none focus:border-accent"
              >
                <option value="signal_follow">AI Signal Follow</option>
                <option value="ma_cross">Moving Average Cross</option>
                <option value="rsi_reversion">RSI Mean Reversion</option>
                <option value="ml_random_forest">ML: Random Forest</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label className="text-[8px] font-bold text-text-muted uppercase tracking-widest flex items-center gap-1"><Calendar size={8} /> Start</label>
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded-sm px-1 py-1 text-[10px] outline-none" />
              </div>
              <div className="space-y-1.5">
                <label className="text-[8px] font-bold text-text-muted uppercase tracking-widest flex items-center gap-1"><Calendar size={8} /> End</label>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded-sm px-1 py-1 text-[10px] outline-none" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[8px] font-bold text-text-muted uppercase tracking-widest">Initial Capital (USD)</label>
              <input 
                type="number" 
                value={capital} 
                onChange={e => setCapital(Number(e.target.value))}
                className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-xs outline-none focus:border-accent"
              />
            </div>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={runBacktest}
            disabled={loading}
            className="flex-1 bg-accent hover:bg-accent/80 disabled:opacity-50 text-white font-black py-2.5 px-3 rounded-md text-[10px] uppercase tracking-widest transition-all duration-300 active:scale-95 shadow-[0_0_15px_rgba(79,110,247,0.3)]"
          >
            {loading ? <Loader2 className="animate-spin mx-auto" size={14} /> : 'Execute Simulation'}
          </button>

          <button
            onClick={loadMassiveHistory}
            disabled={massiveLoading}
            className="flex-1 relative overflow-hidden bg-bg-tertiary border border-border hover:bg-bg-hover disabled:opacity-50 text-text-primary font-black py-2.5 px-3 rounded-md text-[10px] uppercase tracking-widest transition-all duration-300 active:scale-95 group"
          >
            {massiveLoading ? (
              <Loader2 className="animate-spin mx-auto text-accent" size={14} />
            ) : (
              <>
                <span className="relative z-10">Load 2-Year History (Massive)</span>
                <div className="absolute inset-0 bg-accent/10 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out" />
              </>
            )}
          </button>
        </div>

        <div className="flex-1 overflow-hidden flex flex-col">
          <h3 className="text-[9px] font-black uppercase tracking-widest text-text-disabled mb-3 flex items-center gap-2 border-b border-white/5 pb-2">
            <History size={12} /> Audit Trail
          </h3>
          <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2">
            {history.map((h, i) => (
              <div key={i} className="bg-black/20 p-2 border border-white/5 rounded-sm hover:border-white/10 transition-colors cursor-pointer" onClick={() => { setTicker(h.ticker); setResult(h) }}>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-[10px] font-black text-white">{h.ticker}</span>
                  <span className={cn("text-[9px] font-bold", h.totalReturn >= 0 ? 'text-bullish' : 'text-bearish')}>
                    {h.totalReturn >= 0 ? '+' : ''}{h.totalReturn.toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between text-[7px] text-text-muted uppercase">
                  <span>{h.strategy.replace('_', ' ')}</span>
                  <span>{new Date(h.runAt).toLocaleDateString()}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Results Panel */}
      <div className="flex-1 flex flex-col overflow-hidden bg-[#05070a]">
        {!result && !loading ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center opacity-30 select-none">
            <Database size={48} className="mb-4" />
            <h2 className="text-sm font-black uppercase tracking-[0.3em]">Institutional Backtest Engine</h2>
            <p className="text-[10px] uppercase tracking-widest mt-2">Configure strategy parameters to generate alpha insights</p>
          </div>
        ) : loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4">
            <Loader2 className="w-8 h-8 text-accent animate-spin" />
            <div className="space-y-1 text-center">
              <span className="text-[10px] font-black text-accent uppercase tracking-[0.4em] animate-pulse">Running Monte Carlo Paths...</span>
              <p className="text-[8px] text-text-muted uppercase">Validating signal accuracy & slippage models</p>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col p-6 space-y-6 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-500">
            {/* Header Metrics */}
            <div className="grid grid-cols-4 gap-4">
              <MetricBox label="Total Return" value={`${result!.totalReturn.toFixed(2)}%`} trend={result!.totalReturn >= 0 ? 'up' : 'down'} />
              <MetricBox label="CAGR" value={`${result!.cagr.toFixed(2)}%`} trend="none" />
              <MetricBox label="Sharpe Ratio" value={result!.sharpeRatio?.toFixed(2) || '0.00'} trend="none" />
              <MetricBox label="Max Drawdown" value={`${result!.maxDrawdown.toFixed(2)}%`} trend="down" />
            </div>

            {/* Main Chart */}
            <div className="h-72 w-full bg-black/40 border border-white/5 rounded-sm p-4 relative">
              <div className="absolute top-4 left-4 z-10">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-text-muted">Equity Curve (USD)</h3>
              </div>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={equityData}>
                  <defs>
                    <linearGradient id="backtestEquityFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f6ef7" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#4f6ef7" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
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
                    tick={{fontSize: 9, fill: '#7a8098'}} 
                    tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(v >= 100000 ? 0 : 1)}k` : `$${v.toFixed(0)}`)}
                    width={52}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f111b', border: '1px solid rgba(255,255,255,0.1)', fontSize: '10px' }}
                    itemStyle={{ color: '#fff' }}
                    labelStyle={{ color: '#7a8098' }}
                    formatter={(value: number, name: string) => [
                      name === 'equity' ? `$${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : value,
                      name === 'equity' ? 'Equity' : name,
                    ]}
                  />
                  <ReferenceLine y={result!.initialCapital} stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />
                  <Area type="monotone" dataKey="equity" stroke="#4f6ef7" strokeWidth={2} fillOpacity={1} fill="url(#backtestEquityFill)" animationDuration={1500} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-2 gap-6">
              {/* Stats Grid */}
              <div className="space-y-4">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-white border-b border-white/10 pb-2">Execution Metrics</h3>
                <div className="grid grid-cols-2 gap-x-8 gap-y-3">
                  <StatItem label="Win Rate" value={`${result!.winRate.toFixed(1)}%`} />
                  <StatItem label="Profit Factor" value={result!.profitFactor?.toFixed(2) || '0.00'} />
                  <StatItem label="Total Trades" value={result!.totalTrades} />
                  <StatItem label="Avg Hold Time" value={`${result!.avgHoldDays} Days`} />
                  <StatItem label="Winning Trades" value={result!.winningTrades} color="text-bullish" />
                  <StatItem label="Losing Trades" value={result!.losingTrades} color="text-bearish" />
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
                        <th className="py-2 text-right">PnL%</th>
                        <th className="py-2 text-right">Gain</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(result?.trades ?? []).slice().reverse().map((t: any, i: number) => (
                        <tr key={i} className="text-[9px] hover:bg-white/5 transition-colors">
                          <td className="py-2 font-mono text-text-secondary">{new Date(t.exitDate).toLocaleDateString()}</td>
                          <td className={cn("py-2 text-right font-black", t.pnl >= 0 ? 'text-bullish' : 'text-bearish')}>
                            {(t.pnlPct * 100).toFixed(2)}%
                          </td>
                          <td className={cn("py-2 text-right font-mono", t.pnl >= 0 ? 'text-bullish' : 'text-bearish')}>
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
      <span className={cn("text-xs font-black font-mono", color)}>{value}</span>
    </div>
  )
}
