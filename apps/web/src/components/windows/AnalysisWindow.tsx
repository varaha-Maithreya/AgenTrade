'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  getAnalysis,
  getFmpStockNews,
  getNews,
  getFmpOptionsChain,
  getFmpKeyMetrics,
  getFmpProfile,
  getFmpPeers,
  getFmpAnalystEstimates,
  getFmpUpgradesDowngrades,
  getFmpFinancialGrowth,
  getGarch,
  getOptionChain,
  type AnalysisData,
  type Article,
} from '@/lib/api'
import { PriceChart } from '@/components/analysis/price-chart'
import { ProMarketChart } from '@/components/chart/pro-market-chart'
import { TechnicalChart } from '@/components/analysis/technical-chart'
import { FactorBreakdown } from '@/components/analysis/factor-breakdown'
import { EntryExit } from '@/components/analysis/entry-exit'
import { TechnicalPanel } from '@/components/analysis/technical-panel'
import { InsiderPanel } from '@/components/analysis/insider-panel'
import { SignalHistory } from '@/components/analysis/signal-history'
import { formatPrice, formatPercent, changeColor, scoreColor, scoreBgColor, formatScore, cn, formatRelativeTime, sentimentColor } from '@/lib/utils'

type TabId = 'overview' | 'technical' | 'fundamentals' | 'news' | 'options' | 'insider' | 'signals' | 'quant'

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'technical', label: 'Technical' },
  { id: 'fundamentals', label: 'Fundamentals' },
  { id: 'news', label: 'News' },
  { id: 'options', label: 'Options' },
  { id: 'insider', label: 'Insider' },
  { id: 'signals', label: 'Signals' },
  { id: 'quant', label: 'Quant' },
]

interface SupplementalData {
  profile: any
  peers: string[]
  fmpNews: any[]
  internalNews: Article[]
  optionsChain: any[]
  keyMetrics: any[]
  analystEstimates: any[]
  upgradesDowngrades: any
  financialGrowth: any[]
}

const EMPTY_SUPPLEMENTAL: SupplementalData = {
  profile: null,
  peers: [],
  fmpNews: [],
  internalNews: [],
  optionsChain: [],
  keyMetrics: [],
  analystEstimates: [],
  upgradesDowngrades: null,
  financialGrowth: [],
}

interface Props {
  ticker?: string
}

function buildSyntheticStrikes(spot: number): number[] {
  const step = spot > 500 ? 10 : spot > 100 ? 5 : spot > 20 ? 2.5 : 1
  const strikes: number[] = []
  for (let i = -5; i <= 5; i++) strikes.push(Math.round((spot + i * step) * 100) / 100)
  return strikes
}

export function AnalysisWindow({ ticker: initialTicker = 'SPY' }: Props) {
  const [inputValue, setInputValue] = useState(initialTicker.toUpperCase())
  const [currentTicker, setCurrentTicker] = useState(initialTicker.toUpperCase())
  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const [data, setData] = useState<AnalysisData | null>(null)
  const [supplemental, setSupplemental] = useState<SupplementalData>(EMPTY_SUPPLEMENTAL)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (ticker: string) => {
    if (!ticker.trim()) return
    setLoading(true)
    setError(null)
    setData(null)

    try {
      const results = await Promise.allSettled([
        getAnalysis(ticker.toUpperCase(), 365),
        getFmpProfile(ticker),
        getFmpPeers(ticker),
        getFmpStockNews(ticker, 20),
        getNews({ ticker, limit: 20 }),
        getFmpOptionsChain(ticker),
        getFmpKeyMetrics(ticker),
        getFmpAnalystEstimates(ticker),
        getFmpUpgradesDowngrades(ticker),
        getFmpFinancialGrowth(ticker),
      ])

      const analysisPayload = results[0].status === 'fulfilled' ? results[0].value : null
      if (analysisPayload) setData(analysisPayload)
      else setError('Analysis unavailable')

      const nextSupplemental: SupplementalData = {
        profile: results[1].status === 'fulfilled' ? results[1].value : null,
        peers: results[2].status === 'fulfilled'
          ? (Array.isArray(results[2].value) ? results[2].value.map((v: any) => typeof v === 'string' ? v : v.symbol).filter(Boolean).slice(0, 8) : [])
          : [],
        fmpNews: results[3].status === 'fulfilled' ? (results[3].value ?? []) : [],
        internalNews: results[4].status === 'fulfilled' ? (results[4].value ?? []) : [],
        optionsChain: results[5].status === 'fulfilled' ? (results[5].value ?? []) : [],
        keyMetrics: results[6].status === 'fulfilled' ? (results[6].value ?? []) : [],
        analystEstimates: results[7].status === 'fulfilled' ? (results[7].value ?? []) : [],
        upgradesDowngrades: results[8].status === 'fulfilled' ? results[8].value : null,
        financialGrowth: results[9].status === 'fulfilled' ? (results[9].value ?? []) : [],
      }

      if ((!Array.isArray(nextSupplemental.optionsChain) || nextSupplemental.optionsChain.length === 0) && analysisPayload?.quote?.price) {
        try {
          const garch = await getGarch(ticker)
          const synthetic = await getOptionChain({
            spot: Number(analysisPayload.quote.price),
            volatility: Math.max(garch.annualizedVol || 0.24, 0.12),
            daysToExpiry: [7, 30, 90],
            strikes: buildSyntheticStrikes(Number(analysisPayload.quote.price)),
            riskFreeRate: 0.045,
          })
          nextSupplemental.optionsChain = synthetic?.chains ?? []
        } catch {
          nextSupplemental.optionsChain = []
        }
      }

      setSupplemental(nextSupplemental)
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

  const currentPrice = quote?.price ?? 0
  const priceChange = quote?.change ?? 0

  return (
    <div className="absolute inset-0 flex flex-col bg-bg-base overflow-hidden">
      {/* Fixed header */}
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
          <button type="submit" className="bg-bg-card border border-border text-text-secondary text-xs px-2 py-1 rounded hover:border-accent-blue hover:text-text-primary transition-colors">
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
              <span className={`text-xs font-bold px-2 py-0.5 rounded ${scoreColor(multiFactorScore.finalScore)} ${scoreBgColor(multiFactorScore.finalScore)}`}>
                MF {formatScore(multiFactorScore.finalScore)}
              </span>
            )}
            <button onClick={() => fetchData(currentTicker)} className="ml-auto text-xs bg-bg-card border border-border text-text-secondary px-2 py-1 rounded hover:border-accent-blue hover:text-text-primary transition-colors">
              Refresh
            </button>
          </>
        )}
      </div>

      {/* Tab bar */}
      {data && (
        <div className="shrink-0 flex gap-1 px-3 py-1.5 border-b border-border bg-bg-secondary/20 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium transition-colors',
                activeTab === tab.id ? 'bg-accent/15 text-accent' : 'text-text-muted hover:text-text-primary hover:bg-white/5',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Scrollable body */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 py-3 space-y-3">
        {loading && (
          <div className="space-y-3 animate-pulse">
            <div className="h-48 bg-bg-card rounded-lg border border-border" />
            <div className="grid grid-cols-3 gap-3">
              <div className="h-32 bg-bg-card rounded-lg border border-border" />
              <div className="h-32 bg-bg-card rounded-lg border border-border" />
              <div className="h-32 bg-bg-card rounded-lg border border-border" />
            </div>
          </div>
        )}

        {error && !loading && (
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-xs text-status-bearish">{error}</p>
            <button onClick={() => fetchData(currentTicker)} className="text-xs bg-bg-card border border-border text-text-secondary px-3 py-1 rounded hover:border-accent-blue hover:text-text-primary transition-colors">
              Retry
            </button>
          </div>
        )}

        {data && !loading && (
          <>
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-3">
                <div className="grid grid-cols-12 gap-3">
                  <div className="col-span-8">
                    <PriceChart history={priceHistory} ticker={currentTicker} />
                  </div>
                  <div className="col-span-4">
                    <FactorBreakdown mf={multiFactorScore ?? null} fundamental={fundamental ?? null} />
                  </div>
                </div>
                {quote && (
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { label: 'Open', value: formatPrice(quote.open) },
                      { label: 'High', value: formatPrice(quote.high) },
                      { label: 'Low', value: formatPrice(quote.low) },
                      { label: 'Volume', value: quote.volume?.toLocaleString() ?? '--' },
                    ].map((m) => (
                      <div key={m.label} className="rounded-xl border border-border bg-bg-card p-2">
                        <div className="text-[9px] uppercase tracking-widest text-text-muted">{m.label}</div>
                        <div className="text-sm font-semibold text-text-primary num">{m.value}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TECHNICAL TAB */}
            {activeTab === 'technical' && (
              <div className="space-y-3">
                {technical && <TechnicalChart technical={technical} />}
                <div className="grid grid-cols-2 gap-3">
                  <TechnicalPanel t={technical ?? null} />
                  <EntryExit data={entryExit ?? null} currentPrice={currentPrice} />
                </div>
              </div>
            )}

            {/* FUNDAMENTALS TAB */}
            {activeTab === 'fundamentals' && (
              <div className="space-y-3">
                <FactorBreakdown mf={multiFactorScore ?? null} fundamental={fundamental ?? null} />
                {supplemental.keyMetrics.length > 0 && (
                  <div className="rounded-xl border border-border bg-bg-card p-3">
                    <div className="mb-2 text-[10px] uppercase tracking-widest text-text-muted">Key Metrics (TTM)</div>
                    <div className="grid grid-cols-3 gap-2">
                      {Object.entries(supplemental.keyMetrics[0] ?? {})
                        .filter(([k]) => !['date', 'symbol', 'period'].includes(k))
                        .slice(0, 12)
                        .map(([k, v]) => (
                          <div key={k}>
                            <div className="text-[9px] text-text-muted truncate">{k.replace(/([A-Z])/g, ' $1').trim()}</div>
                            <div className="text-xs font-mono text-text-primary">{typeof v === 'number' ? v.toFixed(2) : String(v ?? '--')}</div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
                {supplemental.analystEstimates.length > 0 && (
                  <div className="rounded-xl border border-border bg-bg-card p-3">
                    <div className="mb-2 text-[10px] uppercase tracking-widest text-text-muted">Analyst Estimates</div>
                    <div className="grid grid-cols-2 gap-2">
                      {supplemental.analystEstimates.slice(0, 4).map((est: any, i: number) => (
                        <div key={i} className="flex justify-between text-xs">
                          <span className="text-text-muted">{est.date}</span>
                          <span className="text-text-primary font-mono">EPS est: {est.estimatedEpsAvg?.toFixed(2) ?? '--'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* NEWS TAB */}
            {activeTab === 'news' && (
              <div className="space-y-2">
                {[...(supplemental.fmpNews ?? []), ...(supplemental.internalNews ?? [])].length === 0 && (
                  <div className="py-8 text-center text-xs text-text-muted">No news articles available</div>
                )}
                {[...(supplemental.fmpNews ?? []).map((n: any) => ({ title: n.title, url: n.url, date: n.publishedDate, sentiment: n.sentiment })),
                  ...(supplemental.internalNews ?? []).map((n) => ({ title: n.title, url: n.url, date: n.publishedAt, sentiment: n.sentimentLabel }))
                ].slice(0, 20).map((article, i) => (
                  <a
                    key={i}
                    href={article.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-xl border border-border bg-bg-card p-3 hover:border-accent/30 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs text-text-primary font-medium leading-tight">{article.title}</div>
                      {article.sentiment && (
                        <span className={cn('shrink-0 text-[10px] font-bold', sentimentColor(article.sentiment))}>
                          {article.sentiment}
                        </span>
                      )}
                    </div>
                    {article.date && <div className="mt-1 text-[10px] text-text-muted">{formatRelativeTime(article.date)}</div>}
                  </a>
                ))}
              </div>
            )}

            {/* OPTIONS TAB */}
            {activeTab === 'options' && (
              <div className="space-y-2">
                {(!supplemental.optionsChain || supplemental.optionsChain.length === 0) ? (
                  <div className="py-8 text-center text-xs text-text-muted">No options chain data available</div>
                ) : (
                  supplemental.optionsChain.slice(0, 3).map((chain: any, ci: number) => (
                    <div key={ci} className="rounded-xl border border-border bg-bg-card p-3">
                      <div className="mb-2 text-[10px] uppercase tracking-widest text-text-muted">
                        Expiry: {chain.expirationDate ?? chain.expiry ?? `${chain.daysToExpiry}d`}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px]">
                          <thead>
                            <tr className="text-text-muted border-b border-border">
                              <th className="text-left py-1 pr-2">Strike</th>
                              <th className="text-right py-1 px-2">Call</th>
                              <th className="text-right py-1 px-2">Put</th>
                              <th className="text-right py-1 px-2">IV</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(chain.options ?? chain.strikes ?? []).slice(0, 8).map((opt: any, oi: number) => (
                              <tr key={oi} className="border-b border-border/50">
                                <td className="py-1 pr-2 font-mono text-text-primary">{formatPrice(opt.strike)}</td>
                                <td className="py-1 px-2 text-right font-mono text-bullish">{formatPrice(opt.callPrice ?? opt.call)}</td>
                                <td className="py-1 px-2 text-right font-mono text-bearish">{formatPrice(opt.putPrice ?? opt.put)}</td>
                                <td className="py-1 px-2 text-right font-mono text-text-muted">{((opt.impliedVol ?? opt.iv ?? 0) * 100).toFixed(1)}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* INSIDER TAB */}
            {activeTab === 'insider' && <InsiderPanel data={insiderActivity ?? null} />}

            {/* SIGNALS TAB */}
            {activeTab === 'signals' && <SignalHistory signals={signals} />}

            {/* QUANT TAB */}
            {activeTab === 'quant' && (
              <div className="space-y-3">
                <ProMarketChart
                  ticker={currentTicker}
                  history={priceHistory}
                  analysis={data}
                  mode="quant"
                  className="min-h-[400px]"
                />
                <div className="text-[10px] text-text-muted text-center">
                  Toggle quant overlays (Monte Carlo, Regression, GARCH, Kalman) via the Indicators drawer on the chart.
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
