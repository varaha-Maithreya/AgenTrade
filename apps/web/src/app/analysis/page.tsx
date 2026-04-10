'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search, TrendingUp, BarChart2, ArrowRight } from 'lucide-react'

const QUICK_PICKS = [
  'AAPL', 'NVDA', 'MSFT', 'GOOGL', 'TSLA', 'META', 'AMZN', 'AMD',
  'INTC', 'JPM', 'GS', 'BAC', 'SPY', 'QQQ',
]

export default function AnalysisIndexPage() {
  const router = useRouter()
  const [query, setQuery] = useState('')

  function go(ticker: string) {
    const t = ticker.trim().toUpperCase()
    if (t) router.push(`/analysis/${t}`)
  }

  return (
    <div className="flex flex-col h-full bg-bg-primary">
      {/* Page header */}
      <div className="flex-shrink-0 flex items-center gap-3 px-3 h-9 border-b border-border bg-bg-base">
        <BarChart2 className="w-3.5 h-3.5 text-accent" />
        <span className="panel-label">Analysis</span>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto pt-10 space-y-8">
          {/* Hero */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-accent" />
              <h1 className="text-xl font-semibold text-text-primary">Deep Analysis</h1>
            </div>
            <p className="text-sm text-text-secondary">
              Multi-factor AI-powered analysis: sentiment signals, technical indicators, causal chain reasoning, and insider activity.
            </p>
          </div>

          {/* Search bar */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value.toUpperCase())}
                onKeyDown={e => e.key === 'Enter' && go(query)}
                placeholder="Enter ticker symbol — e.g. NVDA"
                className="w-full bg-bg-elevated border border-border focus:border-accent rounded-sm px-3 py-2.5 pl-9 text-sm text-text-primary placeholder-text-muted outline-none transition-colors"
              />
            </div>
            <button
              onClick={() => go(query)}
              disabled={!query.trim()}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium rounded-sm transition-colors"
            >
              Analyze
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quick picks */}
          <div>
            <p className="panel-label mb-2">Quick Access</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PICKS.map(t => (
                <button
                  key={t}
                  onClick={() => go(t)}
                  className="px-2.5 py-1 bg-bg-elevated hover:bg-bg-hover border border-border hover:border-accent/40 text-xs font-medium text-text-secondary hover:text-accent rounded-sm transition-colors font-mono"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* What you get */}
          <div className="grid grid-cols-2 gap-2 pt-2">
            {[
              { label: 'Signal Score', desc: 'Multi-factor composite — sentiment, techincals, momentum' },
              { label: 'Causal Chains', desc: 'AI-traced news → market impact reasoning' },
              { label: 'Insider Activity', desc: 'SEC Form 4 filings — buy/sell patterns' },
              { label: 'Technical Analysis', desc: 'RSI, MACD, Bollinger Bands, SMA crossovers' },
            ].map(({ label, desc }) => (
              <div key={label} className="bg-bg-elevated border border-border rounded-sm p-3 space-y-0.5">
                <p className="text-[10px] font-semibold text-accent tracking-wider uppercase">{label}</p>
                <p className="text-[11px] text-text-muted">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
