'use client'

import React, { useEffect, useState } from 'react'
import { AlertTriangle, FlaskConical, ListOrdered, Loader2 } from 'lucide-react'
import {
  getGrowthCandidates, getSignalLabReport, runSignalLab,
  type CueResult, type GrowthCandidate, type LabReport,
} from '@/lib/api'
import { cn } from '@/lib/utils'

const DEFAULT_UNIVERSE = 'NVDA AVGO NOW MSFT AMZN META GOOGL AMD TSM ANET CRWD PANW LLY ISRG NFLX ADBE ORCL SHOP MELI UBER'

const verdictStyle: Record<CueResult['verdict'], string> = {
  promoted: 'text-bullish',
  rejected: 'text-bearish',
  insufficient_data: 'text-text-muted',
}
const verdictLabel: Record<CueResult['verdict'], string> = {
  promoted: 'Proven',
  rejected: 'Not proven',
  insufficient_data: 'No data',
}

const parseTickers = (s: string) => [...new Set(s.toUpperCase().split(/[\s,]+/).map(t => t.trim()).filter(Boolean))]
const pct = (v: number | null | undefined, d = 1) => (v == null ? '—' : `${v.toFixed(d)}%`)

export function SignalLabWindow() {
  const [tickers, setTickers] = useState(DEFAULT_UNIVERSE)
  const [years, setYears] = useState(10)
  const [report, setReport] = useState<LabReport | null>(null)
  const [candidates, setCandidates] = useState<GrowthCandidate[] | null>(null)
  const [candidateNotes, setCandidateNotes] = useState<string[]>([])
  const [busy, setBusy] = useState<'lab' | 'rank' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getSignalLabReport().then(r => setReport(r.report)).catch(() => undefined)
  }, [])

  const run = async (kind: 'lab' | 'rank') => {
    const list = parseTickers(tickers)
    if (!list.length) return setError('Enter at least one ticker.')
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'lab') {
        setReport(await runSignalLab(list, years))
      } else {
        const res = await getGrowthCandidates(list)
        setCandidates(res.candidates)
        setCandidateNotes(res.notes)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setBusy(null)
    }
  }

  const families: CueResult['family'][] = ['sentiment', 'hidden', 'price']

  return (
    <div className="h-full flex flex-col bg-bg-base text-text-primary overflow-y-auto custom-scrollbar">
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-8 border-b border-border">
        <span className="panel-label">Signal Lab · cues must prove themselves</span>
        {report && <span className="text-[9px] text-text-muted">Last run {new Date(report.generatedAt).toLocaleString()}</span>}
      </div>

      <div className="p-3 space-y-4">
        <p className="text-[10px] text-text-muted leading-relaxed">
          Each cue is scored against what the stock did 5, 20 and 60 trading days later. Its direction is chosen on the
          first 70% of history and it only counts as proven if it held up on the last 30%, which it never saw. Only
          proven cues feed the candidate ranking and the paper loop. Most cues fail; that is the lab doing its job.
        </p>

        <div className="space-y-2">
          <label className="text-[8px] uppercase tracking-widest text-text-muted">Tickers (same universe you would pick from)</label>
          <textarea
            value={tickers}
            onChange={e => setTickers(e.target.value)}
            rows={2}
            className="w-full bg-bg-elevated border border-border rounded-sm px-2 py-1.5 text-[11px] font-mono uppercase focus:outline-none focus:border-accent"
          />
          <div className="flex flex-wrap items-center gap-2">
            <select value={years} onChange={e => setYears(Number(e.target.value))} className="bg-bg-elevated border border-border rounded-sm px-2 py-1.5 text-[10px]">
              {[5, 10, 15, 20].map(y => <option key={y} value={y}>{y} years</option>)}
            </select>
            <button onClick={() => run('lab')} disabled={!!busy} className="flex items-center gap-1.5 px-3 py-1.5 bg-accent text-accent-foreground rounded-sm text-[10px] font-black uppercase tracking-widest disabled:opacity-50">
              {busy === 'lab' ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} />} Test signals
            </button>
            <button onClick={() => run('rank')} disabled={!!busy} className="flex items-center gap-1.5 px-3 py-1.5 border border-border rounded-sm text-[10px] font-black uppercase tracking-widest hover:bg-bg-elevated disabled:opacity-50">
              {busy === 'rank' ? <Loader2 size={12} className="animate-spin" /> : <ListOrdered size={12} />} Rank growth candidates
            </button>
            {busy && <span className="text-[9px] text-text-muted">Downloading history where needed; this can take a few minutes.</span>}
          </div>
        </div>

        {error && <p className="text-[10px] text-bearish flex gap-2"><AlertTriangle size={11} className="shrink-0 mt-0.5" />{error}</p>}

        {report && (
          <Section title={`Cue results · ${report.tickers.length} tickers · ${report.promoted.length} proven`}>
            <p className="text-[9px] text-text-muted mb-2">
              Held-out period from {report.splitDate ?? 'n/a'}. Returns are {report.benchmark ? `in excess of ${report.benchmark}` : 'raw (no benchmark)'}.
              {' '}{report.tests} tests ran; about {report.expectedFalsePasses} could pass by luck alone, so treat a single proven cue with care.
            </p>
            <table className="w-full text-[10px]">
              <thead>
                <tr className="text-[8px] uppercase tracking-widest text-text-disabled">
                  <th className="text-left py-1">Cue</th><th className="text-left">Result</th><th className="text-right">Horizon</th>
                  <th className="text-right" title="Rank correlation with later returns, held-out period">IC</th>
                  <th className="text-right">t</th>
                  <th className="text-right" title="Top third minus bottom third of readings, average later return">Top−bottom</th>
                  <th className="text-right">Data</th>
                </tr>
              </thead>
              {families.map(f => (
                <tbody key={f} className="divide-y divide-white/5">
                  <tr><td colSpan={7} className="pt-2 pb-1 text-[8px] uppercase tracking-widest text-text-muted">{f === 'hidden' ? 'Hidden cues' : f === 'sentiment' ? 'Sentiment' : 'Price and volume'}</td></tr>
                  {report.cues.filter(c => c.family === f).map(c => {
                    const h = c.horizons.find(x => x.horizon === c.bestHorizon)
                      ?? [...c.horizons].filter(x => x.outOfSample).sort((a, b) => Math.abs(b.outOfSample!.tStat) - Math.abs(a.outOfSample!.tStat))[0]
                    return (
                      <tr key={c.key} title={`${c.description}\n${c.horizons.map(x => `${x.horizon}d: ${x.reason}`).join('\n')}`}>
                        <td className="py-1.5 font-bold">{c.label}</td>
                        <td className={cn('font-black uppercase text-[9px]', verdictStyle[c.verdict])}>
                          {verdictLabel[c.verdict]}{c.verdict === 'promoted' && (c.direction > 0 ? ' ↑' : ' ↓')}
                        </td>
                        <td className="text-right tabular-nums">{h ? `${h.horizon}d` : '—'}</td>
                        <td className="text-right tabular-nums">{h?.outOfSample ? h.outOfSample.ic.toFixed(3) : '—'}</td>
                        <td className="text-right tabular-nums">{h?.outOfSample ? h.outOfSample.tStat.toFixed(1) : '—'}</td>
                        <td className="text-right tabular-nums">{h?.outOfSample ? pct(h.outOfSample.topMinusBottomPct, 2) : '—'}</td>
                        <td className="text-right tabular-nums text-text-muted">{c.coverage.observations ? `${c.coverage.tickers} tk` : 'none'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              ))}
            </table>
            {report.notes.length > 0 && (
              <ul className="mt-2 space-y-1 text-[9px] text-caution list-disc pl-4">
                {report.notes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            )}
          </Section>
        )}

        {candidates && (
          <Section title={`Growth candidates · ${candidates.filter(c => c.eligible).length} eligible`}>
            <table className="w-full text-[10px]">
              <thead>
                <tr className="text-[8px] uppercase tracking-widest text-text-disabled">
                  <th className="text-left py-1">Ticker</th><th className="text-left">Status</th>
                  <th className="text-right" title="Held-out Sharpe of the trend rule vs buy and hold">Held-out Sharpe</th>
                  <th className="text-right">Cues</th><th className="text-right">12-1 mom</th><th className="text-right">1y</th><th className="text-right">Vol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {candidates.map(c => (
                  <tr key={c.ticker} title={[...c.gate.reasons, ...c.notes].join('\n')}>
                    <td className="py-1.5 font-bold">{c.ticker}</td>
                    <td className={cn('font-black uppercase text-[9px]', c.eligible ? 'text-bullish' : 'text-text-muted')}>
                      {c.eligible ? 'Eligible' : c.gate.pass ? 'Cues negative' : 'Failed history check'}
                    </td>
                    <td className="text-right tabular-nums">
                      {c.gate.heldOut ? `${c.gate.heldOut.rule.sharpeRatio.toFixed(2)} / ${c.gate.heldOut.buyAndHold?.sharpeRatio.toFixed(2) ?? '—'}` : '—'}
                    </td>
                    <td className={cn('text-right tabular-nums', c.cues?.stance === 'positive' && 'text-bullish', c.cues?.stance === 'negative' && 'text-bearish')}>
                      {c.cues?.score != null ? c.cues.score.toFixed(2) : 'none proven'}
                    </td>
                    <td className="text-right tabular-nums">{pct(c.momentum12_1Pct)}</td>
                    <td className="text-right tabular-nums">{pct(c.return1yPct)}</td>
                    <td className="text-right tabular-nums text-text-muted">{pct(c.volatilityPct, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="mt-2 space-y-1 text-[9px] text-text-muted list-disc pl-4">
              {candidateNotes.map((n, i) => <li key={i}>{n}</li>)}
              <li>Hover a row for the reasons. Put eligible names in the growth bucket in Portfolio Buckets, within its single-stock limit.</li>
            </ul>
          </Section>
        )}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[10px] font-black uppercase tracking-widest border-b border-white/10 pb-1.5 mb-2">{title}</h3>
      {children}
    </div>
  )
}
