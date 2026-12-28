'use client'

import React, { useEffect, useState } from 'react'
import { AlertTriangle, Loader2, Power, Play, RotateCcw } from 'lucide-react'
import { getTradingStatus, resetPaperAccount, runTradingLoopNow, setKillSwitch, type TradingStatus } from '@/lib/api'
import { cn } from '@/lib/utils'

const money = (v: number) => `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
const limitLabels: Record<string, string> = {
  maxPositionPct: 'Max position',
  riskPerTradePct: 'Risk per trade',
  stopLossPct: 'Stop loss',
  maxDailyLossPct: 'Daily loss limit',
  maxDrawdownPct: 'Drawdown halt',
  maxTradesPerDay: 'Trades per day',
  maxOpenPositions: 'Open positions',
}

export function PaperTradingWindow() {
  const [status, setStatus] = useState<TradingStatus | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    try {
      setStatus(await getTradingStatus())
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load paper account')
    }
  }

  useEffect(() => {
    void load()
    const id = setInterval(load, 60_000)
    return () => clearInterval(id)
  }, [])

  const act = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label)
    setError(null)
    try {
      await fn()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : `${label} failed`)
    } finally {
      setBusy(null)
    }
  }

  if (!status) {
    return (
      <div className="h-full flex items-center justify-center bg-bg-base text-[10px] text-text-muted uppercase tracking-widest">
        {error ?? 'Loading paper account…'}
      </div>
    )
  }

  const a = status.account
  const positions = Object.values(a.positions)
  const lastEquity = a.equityHistory[a.equityHistory.length - 1]?.equity ?? status.equityAtCost
  const totalReturn = a.startingCash > 0 ? (lastEquity / a.startingCash - 1) * 100 : 0

  return (
    <div className="h-full flex flex-col bg-bg-base text-text-primary overflow-y-auto custom-scrollbar">
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-8 border-b border-border">
        <span className="panel-label">Paper Trading · no real orders</span>
        <span className={cn('text-[9px] font-black uppercase', status.loopEnabled ? 'text-bullish' : 'text-text-muted')}>
          Loop {status.loopEnabled ? `on · ${status.tickers.join(', ')}` : 'off (TRADING_LOOP_ENABLED)'}
        </span>
      </div>

      <div className="p-3 space-y-4">
        {error && <p className="text-[10px] text-bearish flex gap-2"><AlertTriangle size={11} className="shrink-0 mt-0.5" />{error}</p>}
        {(a.killSwitch || a.haltedReason) && (
          <div className="border border-bearish/40 bg-bearish/10 text-bearish text-[10px] p-2.5 rounded-sm space-y-1">
            {a.killSwitch && <p>Kill switch is ON. No new buys or rule exits; stop losses still run.</p>}
            {a.haltedReason && <p>Halted: {a.haltedReason}</p>}
          </div>
        )}

        <div className="grid grid-cols-4 gap-3">
          <Kpi label="Equity" value={money(lastEquity)} />
          <Kpi label="Cash" value={money(a.cash)} />
          <Kpi label="Return" value={`${totalReturn.toFixed(2)}%`} tone={totalReturn >= 0 ? 'up' : 'down'} />
          <Kpi label="Trades today" value={String(a.tradesToday)} />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => act('Kill switch', () => setKillSwitch(!a.killSwitch))}
            disabled={!!busy}
            className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[10px] font-black uppercase tracking-widest disabled:opacity-50',
              a.killSwitch ? 'bg-bullish/20 text-bullish border border-bullish/40' : 'bg-bearish/20 text-bearish border border-bearish/40')}
          >
            <Power size={12} /> {a.killSwitch ? 'Turn kill switch off' : 'Kill switch'}
          </button>
          <button onClick={() => act('Run', runTradingLoopNow)} disabled={!!busy} className="flex items-center gap-1.5 px-3 py-1.5 border border-border rounded-sm text-[10px] font-black uppercase tracking-widest hover:bg-bg-elevated disabled:opacity-50">
            {busy === 'Run' ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />} Run rules now
          </button>
          <button
            onClick={() => confirm('Reset the paper account? This clears positions, orders and history.') && act('Reset', () => resetPaperAccount())}
            disabled={!!busy}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-border rounded-sm text-[10px] font-black uppercase tracking-widest hover:bg-bg-elevated disabled:opacity-50"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>

        <Section title={`Positions (${positions.length})`}>
          {positions.length === 0 ? <Empty text="No open positions." /> : (
            <table className="w-full text-[10px]">
              <thead><tr className="text-[8px] uppercase tracking-widest text-text-disabled"><th className="text-left py-1">Ticker</th><th className="text-right">Shares</th><th className="text-right">Avg price</th><th className="text-right">Stop</th></tr></thead>
              <tbody className="divide-y divide-white/5">
                {positions.map(p => (
                  <tr key={p.ticker}><td className="py-1.5 font-bold">{p.ticker}</td><td className="text-right">{p.shares}</td><td className="text-right">{money(p.avgPrice)}</td><td className="text-right text-bearish">{money(p.stopPrice)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        {status.lastRun && (
          <Section title={`Last run · ${new Date(status.lastRun.at).toLocaleString()}`}>
            {status.lastRun.skipped && <p className="text-[10px] text-caution">{status.lastRun.skipped}</p>}
            {status.lastRun.evaluations.length === 0 && <Empty text="Only stops were checked; the daily rule check runs in the last 30 minutes of the session." />}
            {status.lastRun.evaluations.map(e => (
              <div key={e.ticker} className="text-[10px] py-1">
                <span className="font-bold">{e.ticker}</span>{' '}
                <span className={cn('font-black', e.decision === 'BUY' ? 'text-bullish' : e.decision === 'SELL' ? 'text-bearish' : 'text-text-muted')}>{e.decision}</span>
                <p className="text-text-muted leading-snug">{e.reasons.join(' ')}</p>
              </div>
            ))}
          </Section>
        )}

        <Section title="Orders">
          {a.orders.length === 0 ? <Empty text="No paper orders yet." /> : (
            <table className="w-full text-[10px]">
              <tbody className="divide-y divide-white/5">
                {a.orders.slice(0, 25).map((o, i) => (
                  <tr key={i} title={o.notes.join(' ')}>
                    <td className="py-1.5 text-text-muted">{new Date(o.at).toLocaleString()}</td>
                    <td className={o.side === 'BUY' ? 'text-bullish' : 'text-bearish'}>{o.side}</td>
                    <td className="font-bold">{o.ticker}</td>
                    <td className="text-right">{o.shares} @ {money(o.price)}</td>
                    <td className="text-right text-text-muted uppercase">{o.reason}</td>
                    <td className={cn('text-right uppercase', o.status === 'filled' ? 'text-text-secondary' : 'text-caution')}>{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        <Section title="Risk limits">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[10px]">
            {Object.entries(status.limits).map(([k, v]) => (
              <div key={k} className="flex justify-between">
                <span className="text-text-muted">{limitLabels[k] ?? k}</span>
                <span className="tabular-nums">{k.endsWith('Pct') ? `${(v * 100).toFixed(1)}%` : v}</span>
              </div>
            ))}
          </div>
          <p className="text-[9px] text-text-muted mt-1.5">Change these with the RISK_* settings in .env.</p>
        </Section>
      </div>
    </div>
  )
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: 'up' | 'down' }) {
  return (
    <div className="border border-border rounded-sm p-2">
      <p className="text-[8px] uppercase tracking-widest text-text-muted">{label}</p>
      <p className={cn('text-sm font-black tabular-nums', tone === 'up' && 'text-bullish', tone === 'down' && 'text-bearish')}>{value}</p>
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

function Empty({ text }: { text: string }) {
  return <p className="text-[10px] text-text-muted">{text}</p>
}
