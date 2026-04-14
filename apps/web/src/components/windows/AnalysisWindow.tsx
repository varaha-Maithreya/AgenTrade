'use client'

import { useState, useEffect, useCallback } from 'react'
import { getAnalysis, getPricesChart, type AnalysisData, type PricePoint } from '@/lib/api'
import { PriceChart } from '@/components/analysis/price-chart'
import { TechnicalChart } from '@/components/analysis/technical-chart'
import { FactorBreakdown } from '@/components/analysis/factor-breakdown'
import { EntryExit } from '@/components/analysis/entry-exit'
import { TechnicalPanel } from '@/components/analysis/technical-panel'
import { InsiderPanel } from '@/components/analysis/insider-panel'
import { SignalHistory } from '@/components/analysis/signal-history'
import { formatPrice, formatPercent, changeColor, scoreColor, scoreBgColor, formatScore } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'

interface Props {
  ticker?: string
}

export function AnalysisWindow({ ticker: initialTicker = 'SPY' }: Props) {
  const [inputValue, setInputValue] = useState(initialTicker.toUpperCase())
  const [currentTicker, setCurrentTicker] = useState(initialTicker.toUpperCase())
  const [data, setData] = useState<AnalysisData | null>(null)
  const [fastHistory, setFastHistory] = useState<PricePoint[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (ticker: string) => {
    if (!ticker.trim()) return
    setLoading(true)
    setError(null)
    try {
      const result = await getAnalysis(ticker.toUpperCase())
      setData(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analysis')
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData(currentTicker)
  }, [currentTicker, fetchData])

  useEffect(() => {
    let cancelled = false
    getPricesChart(currentTicker, 90)
      .then((res) => {
        if (cancelled) return
        const mapped = (res.data ?? []).map((p) => ({
          date: p.date,
          price: p.price,
          open: p.price,
          high: p.price,
          low: p.price,
          close: p.price,
          volume: 0,
        }))
        setFastHistory(mapped)
      })
      .catch(() => {
        if (cancelled) return
        setFastHistory([])
      })

    return () => { cancelled = true }
  }, [currentTicker])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = inputValue.trim().toUpperCase()
    if (trimmed && trimmed !== currentTicker) {
      setCurrentTicker(trimmed)
    } else if (trimmed === currentTicker) {
      fetchData(currentTicker)
    }
  }

  const { quote, technical, fundamental, multiFactorScore, signals = [], priceHistory = [], insiderActivity, entryExit } =
    data ?? ({} as Partial<AnalysisData>)

  const priceChange = quote?.change ?? 0
  const chartHistory = priceHistory.length > 0 ? priceHistory : ((data?.history?.length ? data.history : fastHistory) ?? [])

  return (
    <div className="absolute inset-0 flex flex-col bg-bg-base overflow-hidden">
      {/* Fixed header — ticker search + price + score bar */}
      <div className="shrink-0 flex items-center gap-3 flex-wrap px-3 py-2 border-b border-border bg-bg-secondary/30">
        <form onSubmit={handleSearch} className="flex items-center gap-1">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value.toUpperCase())}
            placeholder="TICKER"
            className="w-24 bg-bg-card border border-border text-text-primary text-sm font-mono px-2 py-1 rounded focus:outline-none focus:border-accent-blue uppercase tracking-widest"
            spellCheck={false}
          />
          <button
            type="submit"
            className="bg-bg-card border border-border text-text-secondary text-xs px-2 py-1 rounded hover:border-accent-blue hover:text-text-primary transition-colors"
          >
            GO
          </button>
        </form>

        {data && quote && (
          <>
            <span className="text-text-muted text-xs truncate max-w-[180px]">{data.companyName}</span>
            <span className="num text-text-primary font-semibold text-sm">{formatPrice(quote.price)}</span>
            <span className={`num text-xs font-medium ${changeColor(priceChange)}`}>
              {priceChange >= 0 ? '+' : ''}{formatPercent(quote.changePercent)}
            </span>
            {multiFactorScore && (
              <span
                className={`text-xs font-bold px-2 py-0.5 rounded ${scoreColor(multiFactorScore.finalScore)} ${scoreBgColor(multiFactorScore.finalScore)}`}
              >
                MF {formatScore(multiFactorScore.finalScore)}
              </span>
            )}
            <button
              onClick={() => dispatchOpenWindow('QUANT', 'Quant Lab', { ticker: currentTicker })}
              className="ml-auto text-xs bg-bg-card border border-border text-text-secondary px-2 py-1 rounded hover:border-accent-blue hover:text-text-primary transition-colors"
            >
              Quant Tools
            </button>
            <button
              onClick={() => fetchData(currentTicker)}
              className="text-xs bg-bg-card border border-border text-text-secondary px-2 py-1 rounded hover:border-accent-blue hover:text-text-primary transition-colors"
            >
              Refresh
            </button>
          </>
        )}
      </div>

      {/* Scrollable body — independent scroll context */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 py-3 space-y-3">
        {/* Loading skeleton */}
        {loading && (
          <div className="space-y-3 animate-pulse">
            <div className="h-48 bg-bg-card rounded-lg border border-border" />
            <div className="grid grid-cols-3 gap-3">
              <div className="h-32 bg-bg-card rounded-lg border border-border" />
              <div className="h-32 bg-bg-card rounded-lg border border-border" />
              <div className="h-32 bg-bg-card rounded-lg border border-border" />
            </div>
            <div className="h-24 bg-bg-card rounded-lg border border-border" />
          </div>
        )}

        {/* Error state */}
        {error && !loading && (
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-xs text-status-bearish">{error}</p>
            <button
              onClick={() => fetchData(currentTicker)}
              className="text-xs bg-bg-card border border-border text-text-secondary px-3 py-1 rounded hover:border-accent-blue hover:text-text-primary transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Fast chart render path — show price chart as soon as chart bars are available */}
        {!loading && !error && chartHistory.length > 0 && (
          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-8">
              <PriceChart history={chartHistory} ticker={currentTicker} />
            </div>
            <div className="col-span-4">
              {data ? (
                <FactorBreakdown mf={multiFactorScore ?? null} fundamental={fundamental ?? null} />
              ) : (
                <div className="h-full bg-bg-card border border-border rounded-lg p-4 flex items-center justify-center">
                  <span className="text-[10px] uppercase tracking-widest text-text-muted animate-pulse">Loading factors...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Data content */}
        {data && !loading && (
          <>
            {/* Row 2: TechnicalChart */}
            {technical && (
              <div>
                <TechnicalChart technical={technical} />
              </div>
            )}

            {/* Row 3: TechnicalPanel + EntryExit + InsiderPanel */}
            <div className="grid grid-cols-3 gap-3">
              <TechnicalPanel t={technical ?? null} />
              <EntryExit data={entryExit ?? null} currentPrice={quote?.price} />
              <InsiderPanel data={insiderActivity ?? null} />
            </div>

            {/* Row 4: SignalHistory */}
            <SignalHistory signals={signals} />
          </>
        )}
      </div>
    </div>
  )
}
