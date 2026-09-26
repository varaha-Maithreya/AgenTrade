'use client'

import React, { useEffect, useState } from 'react'
import { getSignalAccuracy, evaluateSignals, type SignalAccuracySummary } from '@/lib/api'
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine
} from 'recharts'
import { Loader2, Target, TrendingUp, AlertCircle, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'

export function SignalAccuracy() {
  const [data, setData] = useState<SignalAccuracySummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [evaluating, setEvaluating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const summary = await getSignalAccuracy()
      setData(summary)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const runEvaluation = async () => {
    setEvaluating(true)
    try {
      await evaluateSignals()
      await load()
    } catch (err: any) {
      alert('Evaluation failed: ' + err.message)
    } finally {
      setEvaluating(false)
    }
  }

  useEffect(() => { load() }, [])

  if (loading) return (
    <div className="h-48 flex flex-col items-center justify-center gap-3">
      <Loader2 className="w-6 h-6 text-accent animate-spin" />
      <span className="text-[10px] font-black text-text-muted uppercase tracking-widest animate-pulse">Syncing P&L Vectors...</span>
    </div>
  )

  if (error || !data) return (
    <div className="h-48 flex flex-col items-center justify-center gap-2 p-4 text-center">
      <AlertCircle className="w-5 h-5 text-bearish" />
      <p className="text-[10px] text-bearish font-bold uppercase tracking-wider">{error || 'Data Unavailable'}</p>
      <button onClick={load} className="mt-2 text-[9px] text-accent underline uppercase">Retry Sync</button>
    </div>
  )

  const chartData = Object.entries(data.byLabel).map(([label, stats]) => ({
    label: label.replace('_', ' '),
    accuracy: stats.accuracy7d,
    return: stats.avgReturn7d,
    count: stats.count
  })).sort((a, b) => b.accuracy - a.accuracy)

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* High-level Metrics */}
      <div className="grid grid-cols-4 gap-3">
        <AccuracyBox label="7D Accuracy" value={`${data.accuracy7d}%`} sub={`${data.totalSignals} analyzed`} color="text-bullish" />
        <AccuracyBox label="30D Accuracy" value={`${data.accuracy30d}%`} sub="Historical reach" color="text-accent" />
        <AccuracyBox label="Avg 7D Return" value={`${data.avgReturn7d >= 0 ? '+' : ''}${data.avgReturn7d.toFixed(2)}%`} sub="Alpha per signal" color={data.avgReturn7d >= 0 ? 'text-bullish' : 'text-bearish'} />
        <div className="bg-bg-card/40 border border-white/5 p-3 flex flex-col justify-between">
          <p className="text-[8px] font-black text-text-muted uppercase tracking-widest">Compute Engine</p>
          <button 
            onClick={runEvaluation} 
            disabled={evaluating}
            className="flex items-center gap-2 text-[9px] font-black text-accent hover:text-white transition-colors uppercase disabled:opacity-50"
          >
            {evaluating ? <Loader2 size={10} className="animate-spin" /> : <RefreshCw size={10} />}
            {evaluating ? 'Analyzing...' : 'Force Eval'}
          </button>
        </div>
      </div>

      {/* Accuracy by Signal Type Chart */}
      <div className="grid grid-cols-[1fr_300px] gap-6">
        <div className="h-64 bg-black/20 border border-white/5 p-4 rounded-sm relative">
          <div className="absolute top-4 left-4 z-10">
            <h3 className="text-[9px] font-black uppercase tracking-widest text-text-muted">Accuracy by Logic Label</h3>
          </div>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 40, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#202437" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 8, fill: '#7a8098' }}
                axisLine={false}
                tickLine={false}
                interval={0}
                tickFormatter={(value: string) => (value.length > 10 ? `${value.slice(0, 9)}…` : value)}
              />
              <YAxis domain={[0, 100]} tick={{fontSize: 8, fill: '#7a8098'}} axisLine={false} tickLine={false} tickFormatter={(v: number) => `${v}%`} />
              <ReferenceLine y={50} stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />
              <Tooltip 
                contentStyle={{ backgroundColor: '#0f111b', border: '1px solid rgba(255,255,255,0.1)', fontSize: '10px' }}
                labelStyle={{ color: '#fff' }}
                cursor={{fill: 'rgba(255,255,255,0.05)'}}
                formatter={(value: number, _name: string, item: { payload?: { count?: number } }) => [`${value}% (${item.payload?.count ?? 0} signals)`, '7D accuracy']}
              />
              <Bar dataKey="accuracy" radius={[2, 2, 0, 0]} animationDuration={1000}>
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.accuracy > 60 ? '#22c55e' : entry.accuracy > 40 ? '#f59e0b' : '#ef4444'} fillOpacity={0.8} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="space-y-4">
          <h3 className="text-[9px] font-black uppercase tracking-widest text-white border-b border-white/10 pb-2">Label Decomposition</h3>
          <div className="space-y-2 overflow-y-auto max-h-[200px] custom-scrollbar pr-2">
            {chartData.map((s, i) => (
              <div key={i} className="flex flex-col bg-white/5 p-2 rounded-sm border border-white/5">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-[10px] font-black text-white uppercase">{s.label}</span>
                  <span className={cn("text-[10px] font-mono font-black", s.accuracy > 50 ? 'text-bullish' : 'text-bearish')}>{s.accuracy}%</span>
                </div>
                <div className="flex justify-between items-center text-[8px] font-mono text-text-muted uppercase">
                  <span>Samples: {s.count}</span>
                  <span className={s.return >= 0 ? 'text-bullish' : 'text-bearish'}>Avg Ret: {s.return >= 0 ? '+' : ''}{s.return.toFixed(2)}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function AccuracyBox({ label, value, sub, color }: { label: string, value: string, sub: string, color: string }) {
  return (
    <div className="bg-bg-card/40 border border-white/5 p-3">
      <p className="text-[8px] font-black text-text-muted uppercase tracking-[0.2em] mb-1">{label}</p>
      <div className="flex items-baseline gap-2">
        <span className={cn("text-lg font-black tabular-nums tracking-tighter", color)}>{value}</span>
        <span className="text-[8px] text-text-disabled uppercase font-mono">{sub}</span>
      </div>
    </div>
  )
}
