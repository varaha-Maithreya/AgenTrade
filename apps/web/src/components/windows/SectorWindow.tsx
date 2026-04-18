'use client'

import React, { useState, useEffect } from 'react'
import { getSectorOverview, type SectorDetail, type SectorStockListMode } from '@/lib/api'
import { Loader2, AlertCircle, TrendingUp, TrendingDown, Activity, Globe } from 'lucide-react'
import { formatPercent, formatPrice, changeColor, scoreColor } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'

interface Props {
  slug?: string
  mode?: SectorStockListMode
}

export function SectorWindow({ slug, mode }: Props) {
  const [data, setData] = useState<SectorDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stockListMode, setStockListMode] = useState<SectorStockListMode>(mode ?? 'dynamic')
  const [viewMode, setViewMode] = useState<'movers' | 'volatile'>('movers')

  useEffect(() => {
    if (mode) {
      setStockListMode(mode)
    }
  }, [mode])

  useEffect(() => {
    if (!slug) {
      setError('Missing sector slug')
      setData(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    getSectorOverview(slug, { mode: stockListMode, limit: 40 })
      .then(setData)
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [slug, stockListMode])

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 bg-bg-base/50">
        <Loader2 className="w-6 h-6 text-accent animate-spin" />
        <span className="text-[10px] font-black text-text-muted uppercase tracking-[0.3em] animate-pulse">Decomposing Sector...</span>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 p-6 text-center bg-bg-base/50">
        <AlertCircle className="w-6 h-6 text-bearish" />
        <p className="text-xs text-bearish font-bold uppercase tracking-wider">{error || 'Sector Not Found'}</p>
        <button 
          onClick={() => window.location.reload()}
          className="mt-2 px-4 py-2 bg-bg-card border border-border text-[10px] font-black uppercase tracking-widest hover:border-accent transition-colors"
        >
          Re-establish Connection
        </button>
      </div>
    )
  }

  const sector = data.sector
  const apiTickers = Array.isArray(data.tickers) ? data.tickers : []
  const companies = Array.isArray(data.companies) ? data.companies : []
  const derivedTickers = companies.map((c) => ({
    ticker: c.ticker,
    companyName: c.name || c.companyName || c.ticker,
    price: c.price ?? 0,
    changePct: c.changePct ?? 0,
    finalScore: c.finalScore ?? c.score ?? 50,
    signalSummary: c.signalSummary || 'No recent signal summary',
    label: c.finalLabel || c.label || 'WATCH',
  }))
  const tickers = apiTickers.length > 0
    ? apiTickers.map((t) => ({
        ticker: t.ticker,
        companyName: (t as any).companyName || t.ticker,
        price: t.price ?? 0,
        changePct: t.changePct ?? t.changePercent ?? 0,
        finalScore: (t as any).finalScore ?? 50,
        signalSummary: 'Live market snapshot',
        label: 'WATCH',
      }))
    : derivedTickers
  const signals = Array.isArray(data.signals) ? data.signals : []
  const realtimeChange = typeof sector?.realtimeChange === 'number'
    ? sector.realtimeChange
    : (tickers.length
      ? tickers.reduce((acc, t) => acc + (Number.isFinite(t.changePct) ? t.changePct : 0), 0) / tickers.length
      : null)
  const avgScore = typeof sector?.avgScore === 'number'
    ? sector.avgScore
    : (tickers.length ? tickers.reduce((acc, t) => acc + (t.finalScore ?? 50), 0) / tickers.length : 50)
  const sortedTickers = [...tickers].sort((a, b) => {
    if (viewMode === 'volatile') {
      return Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0)
    }
    return (b.changePct ?? 0) - (a.changePct ?? 0)
  })
  const isPositive = (realtimeChange ?? 0) >= 0

  return (
    <div className="flex flex-col h-full bg-bg-base overflow-hidden">
      {/* Sector Header */}
      <div className="shrink-0 p-4 border-b border-white/5 bg-bg-secondary/30">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-sm ${isPositive ? 'bg-bullish/10 text-bullish' : 'bg-bearish/10 text-bearish'} border border-current/20`}>
              {isPositive ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
            </div>
            <div>
              <h2 className="text-sm font-black text-white uppercase tracking-wider leading-none mb-1">{sector.sectorName || sector.name || 'Sector'}</h2>
              <div className="flex items-center gap-2 text-[9px] font-mono text-text-muted uppercase">
                <span className="flex items-center gap-1"><Activity size={10} className="opacity-50" /> {sector.direction}</span>
                <span className="opacity-20">|</span>
                <span className="flex items-center gap-1"><Globe size={10} className="opacity-50" /> Real-time Performance</span>
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className={`text-lg font-black tracking-tighter ${isPositive ? 'text-bullish' : 'text-bearish'}`}>
              {realtimeChange !== null ? `${realtimeChange >= 0 ? '+' : ''}${realtimeChange.toFixed(2)}%` : '---'}
            </div>
            <div className={`text-[9px] font-bold uppercase tracking-widest ${scoreColor(avgScore)}`}>
              SENTIMENT: {avgScore.toFixed(0)}
            </div>
          </div>
        </div>
        <p className="text-[10px] text-text-secondary leading-relaxed max-w-2xl line-clamp-2">
          {sector.description || 'Live movers and volatility view for this sector.'}
        </p>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-12 overflow-hidden">
        {/* Tickers List */}
        <div className="col-span-7 flex flex-col border-r border-white/5 overflow-hidden">
          <div className="px-4 py-2 bg-bg-header/50 border-b border-white/5 flex justify-between items-center shrink-0">
            <span className="text-[9px] font-black text-text-muted uppercase tracking-widest">Active Constituents</span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setStockListMode('static')}
                  className={`px-2 py-0.5 text-[8px] font-black uppercase border ${stockListMode === 'static' ? 'border-accent text-accent bg-accent/10' : 'border-white/10 text-text-muted'}`}
                >
                  Static
                </button>
                <button
                  onClick={() => setStockListMode('dynamic')}
                  className={`px-2 py-0.5 text-[8px] font-black uppercase border ${stockListMode === 'dynamic' ? 'border-accent text-accent bg-accent/10' : 'border-white/10 text-text-muted'}`}
                >
                  Dynamic
                </button>
              </div>
              <span className="h-3 w-px bg-white/10" />
              <button
                onClick={() => setViewMode('movers')}
                className={`px-2 py-0.5 text-[8px] font-black uppercase border ${viewMode === 'movers' ? 'border-accent text-accent bg-accent/10' : 'border-white/10 text-text-muted'}`}
              >
                Movers
              </button>
              <button
                onClick={() => setViewMode('volatile')}
                className={`px-2 py-0.5 text-[8px] font-black uppercase border ${viewMode === 'volatile' ? 'border-accent text-accent bg-accent/10' : 'border-white/10 text-text-muted'}`}
              >
                Volatile
              </button>
              <span className="text-[9px] font-mono text-accent">{sortedTickers.length} Assets</span>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-1">
            <table className="w-full text-left border-separate border-spacing-y-1">
              <thead>
                <tr className="text-[8px] font-black text-text-disabled uppercase tracking-widest">
                  <th className="px-3 py-1">Symbol</th>
                  <th className="px-3 py-1 text-right">Price</th>
                  <th className="px-3 py-1 text-right">Chg%</th>
                  <th className="px-3 py-1 text-right">MF Score</th>
                  <th className="px-3 py-1"></th>
                </tr>
              </thead>
              <tbody>
                {sortedTickers.map((t) => (
                  <tr key={t.ticker} className="group bg-bg-card/30 hover:bg-bg-card transition-colors">
                    <td className="px-3 py-2 border-l-2 border-transparent group-hover:border-accent">
                      <div className="flex flex-col">
                        <span className="text-[11px] font-black text-white">{t.ticker}</span>
                        <span className="text-[8px] text-text-muted uppercase truncate max-w-[120px]">{t.companyName}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right text-[10px] font-mono font-bold text-text-primary">
                      {formatPrice(t.price)}
                    </td>
                    <td className={`px-3 py-2 text-right text-[10px] font-mono font-black ${changeColor(t.changePct)}`}>
                      {t.changePct >= 0 ? '+' : ''}{formatPercent(t.changePct)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-sm bg-black/20 ${scoreColor(t.finalScore ?? 50)}`}>
                        {(t.finalScore ?? 50).toFixed(0)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button 
                        onClick={() => dispatchOpenWindow('ANALYSIS', t.ticker, { ticker: t.ticker })}
                        className="px-2 py-1 bg-accent/10 border border-accent/30 text-accent text-[8px] font-black uppercase hover:bg-accent hover:text-white transition-all"
                      >
                        Analyze
                      </button>
                    </td>
                  </tr>
                ))}
                {sortedTickers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-[9px] text-text-muted uppercase tracking-widest">
                      No active tickers available for this sector.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Signals/News Feed */}
        <div className="col-span-5 flex flex-col overflow-hidden bg-bg-card/10">
          <div className="px-4 py-2 bg-bg-header/50 border-b border-white/5 shrink-0">
            <span className="text-[9px] font-black text-text-muted uppercase tracking-widest">Sector Transmission</span>
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">
            {signals.length > 0 ? signals.map((s) => (
              <div key={s.id} className="relative pl-3 border-l border-white/10 group">
                <div className={`absolute top-0 left-[-1px] w-[2px] h-3 ${changeColor(s.score - 50)}`} />
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[9px] font-black text-accent">{s.ticker}</span>
                  <span className="text-[7px] font-mono text-text-disabled uppercase">{new Date(s.generatedAt).toLocaleTimeString()}</span>
                </div>
                <h4 className="text-[10px] font-bold text-text-primary leading-tight group-hover:text-white transition-colors cursor-pointer" onClick={() => dispatchOpenWindow('ANALYSIS', s.ticker, { ticker: s.ticker })}>
                  {s.headline}
                </h4>
                <div className="mt-2 flex items-center gap-3">
                   <div className="flex items-center gap-1">
                     <div className="w-1 h-1 rounded-full bg-bullish" />
                     <span className="text-[8px] font-mono text-text-muted uppercase">Confidence: 84%</span>
                   </div>
                </div>
              </div>
            )) : (
              sortedTickers.slice(0, 12).map((t) => (
                <div key={`${t.ticker}-derived`} className="relative pl-3 border-l border-white/10 group">
                  <div className={`absolute top-0 left-[-1px] w-[2px] h-3 ${changeColor((t.finalScore ?? 50) - 50)}`} />
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[9px] font-black text-accent">{t.ticker}</span>
                    <span className="text-[7px] font-mono text-text-disabled uppercase">{t.label}</span>
                  </div>
                  <h4
                    className="text-[10px] font-bold text-text-primary leading-tight group-hover:text-white transition-colors cursor-pointer"
                    onClick={() => dispatchOpenWindow('ANALYSIS', t.ticker, { ticker: t.ticker })}
                  >
                    {t.signalSummary}
                  </h4>
                </div>
              ))
            )}
          </div>
          <div className="p-3 bg-bg-base/50 border-t border-white/5 shrink-0">
            <div className="flex justify-between items-center text-[8px] font-mono text-text-disabled uppercase">
              <span>SCANNER: ONLINE</span>
              <span className="text-accent">STABLE</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
