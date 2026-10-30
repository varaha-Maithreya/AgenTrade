'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { AlertTriangle, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { AuthPrompt } from '@/components/auth/RequireAuth'
import { useAuth } from '@/components/auth/AuthProvider'
import {
  analyzeBucketPlan, backtestBucketPlan, deleteBucketPlan, getBucketPlans, getBucketTemplates, saveBucketPlan,
  type Bucket, type BucketBacktest, type BucketPlan, type BucketPlanAnalysis, type BucketRole, type BucketTemplate,
} from '@/lib/api'
import { cn } from '@/lib/utils'

const ROLES: BucketRole[] = ['core', 'growth', 'thematic', 'speculative', 'cash']

const money = (v: number) => `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const pct = (v: number, d = 1) => `${v.toFixed(d)}%`

/** "NOW, AVGO:2" → [{NOW,1},{AVGO,2}] */
function parseTickers(text: string): Bucket['tickers'] {
  return text
    .split(/[,\s]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(part => {
      const [t, w] = part.split(':')
      return { ticker: t.toUpperCase(), weight: w ? Number(w) || 1 : 1 }
    })
}

const tickersToText = (tickers: Bucket['tickers']) =>
  tickers.map(t => (t.weight === 1 ? t.ticker : `${t.ticker}:${t.weight}`)).join(', ')

interface DraftBucket extends Omit<Bucket, 'tickers'> {
  tickersText: string
}

const toDraft = (b: Bucket): DraftBucket => ({ ...b, tickersText: tickersToText(b.tickers) })
const fromDraft = (d: DraftBucket): Bucket => {
  const { tickersText, ...rest } = d
  return { ...rest, tickers: d.role === 'cash' ? [] : parseTickers(tickersText) }
}

export function BucketsWindow() {
  const { user, loading: authLoading } = useAuth()
  const [templates, setTemplates] = useState<BucketTemplate[]>([])
  const [plans, setPlans] = useState<BucketPlan[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [name, setName] = useState('My growth plan')
  const [cash, setCash] = useState(0)
  const [drafts, setDrafts] = useState<DraftBucket[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [newMoney, setNewMoney] = useState(2000)
  const [analysis, setAnalysis] = useState<BucketPlanAnalysis | null>(null)
  const [analyzing, setAnalyzing] = useState(false)

  const [years, setYears] = useState(10)
  const [rebalance, setRebalance] = useState('quarterly')
  const [bt, setBt] = useState<BucketBacktest | null>(null)
  const [btLoading, setBtLoading] = useState(false)

  const loadPlans = async (selectId?: string) => {
    const [t, p] = await Promise.all([getBucketTemplates(), getBucketPlans()])
    setTemplates(t)
    setPlans(p)
    const pick = p.find(x => x.id === selectId) ?? p[0]
    if (pick) openPlan(pick)
    else if (t[0]) applyTemplate(t[0])
  }

  useEffect(() => {
    if (authLoading || !user) return
    loadPlans().catch(err => setError(err instanceof Error ? err.message : 'Failed to load plans'))
  }, [authLoading, user?.id])

  const openPlan = (p: BucketPlan) => {
    setSelectedId(p.id)
    setName(p.name)
    setCash(p.cash ?? 0)
    setDrafts(p.buckets.map(toDraft))
    setAnalysis(null)
    setBt(null)
  }

  const applyTemplate = (t: BucketTemplate) => {
    setSelectedId(null)
    setName(t.name)
    setDrafts(t.buckets.map(toDraft))
    setAnalysis(null)
    setBt(null)
  }

  const totalTarget = useMemo(() => drafts.reduce((s, d) => s + (Number(d.targetPct) || 0), 0), [drafts])

  const update = (i: number, patch: Partial<DraftBucket>) =>
    setDrafts(prev => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)))

  const addBucket = () =>
    setDrafts(prev => [...prev, { id: `bucket-${Date.now()}`, name: 'New bucket', role: 'growth', targetPct: 0, tickersText: '' }])

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const saved = await saveBucketPlan({ name, cash, buckets: drafts.map(fromDraft) })
      await loadPlans(saved.id)
      await analyze(saved.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!selectedId || !confirm(`Delete "${name}"?`)) return
    await deleteBucketPlan(selectedId)
    setSelectedId(null)
    await loadPlans()
  }

  const analyze = async (id = selectedId) => {
    if (!id) return
    setAnalyzing(true)
    setError(null)
    try {
      setAnalysis(await analyzeBucketPlan(id, newMoney))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed')
    } finally {
      setAnalyzing(false)
    }
  }

  const runBacktest = async () => {
    if (!selectedId) return
    setBtLoading(true)
    setError(null)
    try {
      setBt(await backtestBucketPlan(selectedId, { years, rebalance }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest failed')
    } finally {
      setBtLoading(false)
    }
  }

  const btChart = useMemo(() => {
    if (!bt) return []
    const spy = new Map(bt.spy.equityCurve.map(p => [p.date, p.equity]))
    return bt.plan.equityCurve.map(p => ({ date: p.date, plan: p.equity, spy: spy.get(p.date) }))
  }, [bt])

  if (authLoading) {
    return <div className="h-full flex items-center justify-center text-[10px] text-text-muted uppercase tracking-widest animate-pulse">Loading…</div>
  }
  if (!user) return <AuthPrompt feature="portfolio" />

  const dirty = selectedId == null

  return (
    <div className="h-full flex bg-bg-base text-text-primary overflow-hidden">
      {/* Editor */}
      <div className="w-[380px] shrink-0 border-r border-border flex flex-col overflow-y-auto custom-scrollbar">
        <div className="p-3 space-y-3 border-b border-border">
          <div className="flex gap-2">
            <select
              value={selectedId ?? ''}
              onChange={e => {
                const p = plans.find(x => x.id === e.target.value)
                if (p) openPlan(p)
              }}
              className="flex-1 bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-[11px] outline-none"
            >
              <option value="" disabled>{plans.length ? 'Saved plans…' : 'No saved plans yet'}</option>
              {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {selectedId && (
              <button onClick={remove} title="Delete plan" className="px-2 text-text-muted hover:text-bearish"><Trash2 size={13} /></button>
            )}
          </div>
          <div>
            <p className="text-[9px] uppercase tracking-widest text-text-muted mb-1.5">Start from a template</p>
            <div className="flex flex-wrap gap-1.5">
              {templates.map(t => (
                <button key={t.id} onClick={() => applyTemplate(t)} title={t.summary} className="px-2 py-1 text-[10px] border border-border rounded-sm hover:bg-bg-elevated">
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-3 space-y-3 flex-1">
          <div className="grid grid-cols-[1fr_110px] gap-2">
            <label className="space-y-1">
              <span className="text-[9px] uppercase tracking-widest text-text-muted">Plan name</span>
              <input value={name} onChange={e => setName(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-[11px] outline-none focus:border-accent" />
            </label>
            <label className="space-y-1">
              <span className="text-[9px] uppercase tracking-widest text-text-muted">Cash held ($)</span>
              <input type="number" min={0} value={cash} onChange={e => setCash(Number(e.target.value))} className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-[11px] outline-none focus:border-accent" />
            </label>
          </div>

          {drafts.map((d, i) => (
            <div key={d.id} className="border border-border rounded-sm p-2 space-y-2 bg-bg-card/30">
              <div className="flex gap-2 items-center">
                <input value={d.name} onChange={e => update(i, { name: e.target.value })} className="flex-1 bg-transparent border-b border-white/10 text-[11px] font-bold outline-none focus:border-accent" />
                <button onClick={() => setDrafts(prev => prev.filter((_, j) => j !== i))} title="Remove bucket" className="text-text-muted hover:text-bearish"><Trash2 size={12} /></button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select value={d.role} onChange={e => update(i, { role: e.target.value as BucketRole })} className="bg-black/40 border border-white/10 rounded-sm px-1 py-1 text-[10px] outline-none">
                  {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                <label className="flex items-center gap-1 text-[10px] text-text-muted">
                  <input type="number" min={0} max={100} value={d.targetPct} onChange={e => update(i, { targetPct: Number(e.target.value) })} className="w-full bg-black/40 border border-white/10 rounded-sm px-1 py-1 text-[10px] text-text-primary outline-none" />%
                </label>
                <label className="flex items-center gap-1 text-[10px] text-text-muted" title="Max share of the whole plan for any one stock in this bucket">
                  max<input type="number" min={0} max={100} value={d.maxSinglePct ?? ''} placeholder="10" onChange={e => update(i, { maxSinglePct: e.target.value === '' ? undefined : Number(e.target.value) })} className="w-full bg-black/40 border border-white/10 rounded-sm px-1 py-1 text-[10px] text-text-primary outline-none" />%
                </label>
              </div>
              {d.role !== 'cash' && (
                <input
                  value={d.tickersText}
                  onChange={e => update(i, { tickersText: e.target.value })}
                  placeholder="Tickers, e.g. VTI or NOW, AVGO:2"
                  className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1 text-[10px] outline-none focus:border-accent"
                />
              )}
              {d.description && <p className="text-[9px] text-text-muted leading-snug">{d.description}</p>}
            </div>
          ))}

          <div className="flex items-center justify-between">
            <button onClick={addBucket} className="flex items-center gap-1 text-[10px] text-accent hover:text-white"><Plus size={12} /> Add bucket</button>
            <span className={cn('text-[10px] font-bold', Math.abs(totalTarget - 100) <= 0.5 ? 'text-bullish' : 'text-bearish')}>Total {pct(totalTarget, 0)}</span>
          </div>

          <button
            onClick={save}
            disabled={saving || Math.abs(totalTarget - 100) > 0.5}
            className="w-full flex items-center justify-center gap-1.5 bg-accent hover:bg-accent/80 disabled:opacity-40 text-accent-foreground font-black py-2 rounded-md text-[10px] uppercase tracking-widest"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Save plan
          </button>
          <p className="text-[9px] text-text-muted leading-snug">Templates are starting points for learning, not personal financial advice.</p>
        </div>
      </div>

      {/* Analysis */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-5">
        {error && (
          <div className="flex items-start gap-2 border border-bearish/40 bg-bearish/10 text-bearish text-[10px] p-2.5 rounded-sm">
            <AlertTriangle size={12} className="shrink-0 mt-0.5" /> {error}
          </div>
        )}

        {dirty ? (
          <div className="h-full flex items-center justify-center text-[11px] text-text-muted text-center px-8">
            Adjust the buckets and tickers on the left, then save the plan to compare it with your holdings and backtest it.
          </div>
        ) : (
          <>
            <div className="flex items-end gap-3">
              <label className="space-y-1">
                <span className="text-[9px] uppercase tracking-widest text-text-muted">New money to invest ($)</span>
                <input type="number" min={0} value={newMoney} onChange={e => setNewMoney(Number(e.target.value))} className="w-32 bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-[11px] outline-none focus:border-accent" />
              </label>
              <button onClick={() => analyze()} disabled={analyzing} className="px-3 py-1.5 bg-accent text-accent-foreground rounded-sm text-[10px] font-black uppercase tracking-widest disabled:opacity-50">
                {analyzing ? <Loader2 size={12} className="animate-spin" /> : 'Compare with my holdings'}
              </button>
            </div>

            {analysis && (
              <div className="space-y-4">
                {analysis.warnings.length > 0 && (
                  <div className="border border-caution/40 bg-caution/10 text-caution text-[10px] p-2.5 rounded-sm space-y-1">
                    {analysis.warnings.map((w, i) => <p key={i} className="flex gap-2"><AlertTriangle size={11} className="shrink-0 mt-0.5" />{w}</p>)}
                  </div>
                )}

                <div>
                  <h3 className="text-[10px] font-black uppercase tracking-widest border-b border-white/10 pb-1.5 mb-2">
                    Buckets vs target · total {money(analysis.totalValue)}
                  </h3>
                  <div className="space-y-2.5">
                    {analysis.buckets.map(b => (
                      <div key={b.id}>
                        <div className="flex justify-between text-[10px] mb-1">
                          <span className="font-bold">{b.name} <span className="text-text-muted font-normal">· {b.holdings.map(h => h.ticker).join(', ') || b.role}</span></span>
                          <span className="tabular-nums">
                            {pct(b.actualPct)} <span className="text-text-muted">/ {pct(b.targetPct, 0)}</span>
                            <span className={cn('ml-2', b.gap >= 0 ? 'text-bullish' : 'text-bearish')}>{b.gap >= 0 ? '+' : ''}{money(b.gap)}</span>
                          </span>
                        </div>
                        <div className="relative h-2 bg-white/5 rounded-sm overflow-hidden">
                          <div className="absolute inset-y-0 left-0 bg-accent/70" style={{ width: `${Math.min(b.actualPct, 100)}%` }} />
                          <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${Math.min(b.targetPct, 100)}%` }} title="Target" />
                        </div>
                      </div>
                    ))}
                    {analysis.unassigned.length > 0 && (
                      <p className="text-[10px] text-text-muted">Not in any bucket: {analysis.unassigned.map(u => `${u.ticker} (${pct(u.pctOfPlan)})`).join(', ')}</p>
                    )}
                  </div>
                </div>

                {analysis.newMoney && (
                  <div>
                    <h3 className="text-[10px] font-black uppercase tracking-widest border-b border-white/10 pb-1.5 mb-2">Where {money(analysis.newMoney.amount)} would go</h3>
                    <table className="w-full text-[10px]">
                      <tbody className="divide-y divide-white/5">
                        {analysis.newMoney.allocations.map(a => (
                          <tr key={a.bucketId}>
                            <td className="py-1.5">{a.bucketName}</td>
                            <td className="py-1.5 text-text-muted">{a.suggestedTicker ?? 'keep as cash'}</td>
                            <td className="py-1.5 text-right tabular-nums font-bold">{money(a.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="text-[9px] text-text-muted mt-1.5">Fills the most underweight buckets first, so the plan moves toward target without selling anything.</p>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-end gap-3">
                <label className="space-y-1">
                  <span className="text-[9px] uppercase tracking-widest text-text-muted">Years</span>
                  <select value={years} onChange={e => setYears(Number(e.target.value))} className="bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-[11px] outline-none">
                    {[3, 5, 10, 15, 20].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[9px] uppercase tracking-widest text-text-muted">Rebalance</span>
                  <select value={rebalance} onChange={e => setRebalance(e.target.value)} className="bg-black/40 border border-white/10 rounded-sm px-2 py-1.5 text-[11px] outline-none">
                    {['none', 'monthly', 'quarterly', 'yearly'].map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </label>
                <button onClick={runBacktest} disabled={btLoading} className="px-3 py-1.5 border border-border hover:bg-bg-elevated rounded-sm text-[10px] font-black uppercase tracking-widest disabled:opacity-50">
                  {btLoading ? <Loader2 size={12} className="animate-spin" /> : 'Backtest plan vs SPY'}
                </button>
              </div>

              {bt && (
                <div className="space-y-3">
                  {bt.warnings.map((w, i) => <p key={i} className="text-[10px] text-caution flex gap-2"><AlertTriangle size={11} className="shrink-0 mt-0.5" />{w}</p>)}
                  <table className="w-full text-[10px]">
                    <thead>
                      <tr className="text-[8px] uppercase tracking-widest text-text-disabled">
                        <th className="text-left py-1"></th><th className="text-right">Return</th><th className="text-right">CAGR</th><th className="text-right">Sharpe</th><th className="text-right">Max DD</th><th className="text-right">Volatility</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {[{ label: 'This plan', m: bt.plan }, { label: 'SPY', m: bt.spy }].map(r => (
                        <tr key={r.label}>
                          <td className="py-1.5 font-bold">{r.label}</td>
                          <td className="text-right tabular-nums">{pct(r.m.totalReturn)}</td>
                          <td className="text-right tabular-nums">{pct(r.m.cagr)}</td>
                          <td className="text-right tabular-nums">{r.m.sharpeRatio.toFixed(2)}</td>
                          <td className="text-right tabular-nums">{pct(r.m.maxDrawdown)}</td>
                          <td className="text-right tabular-nums">{pct(r.m.volatility)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={btChart}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#202437" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#7a8098' }} minTickGap={50} axisLine={false} tickLine={false} />
                        <YAxis orientation="right" width={52} tick={{ fontSize: 9, fill: '#7a8098' }} tickFormatter={(v: number) => `$${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                        <Tooltip contentStyle={{ backgroundColor: '#0f111b', border: '1px solid rgba(255,255,255,0.1)', fontSize: '10px' }} formatter={(v: number, n: string) => [money(v), n]} />
                        <Legend wrapperStyle={{ fontSize: 9 }} />
                        <Line dataKey="plan" name="This plan" stroke="#4f6ef7" dot={false} strokeWidth={2} isAnimationActive={false} />
                        <Line dataKey="spy" name="SPY" stroke="#a3a8bd" dot={false} strokeWidth={1.25} isAnimationActive={false} connectNulls />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="text-[9px] text-text-muted">Backtests the target mix, rebalanced on the schedule above, with trading costs. Past results do not predict future returns.</p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
