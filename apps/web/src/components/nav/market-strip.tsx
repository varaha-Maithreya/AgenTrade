'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import { AuthStatus } from '@/components/auth/AuthStatus'
import { fetchAPI } from '@/lib/api'

interface IndexQuote {
  ticker: string
  label: string
  price: number
  change: number
  changePct: number
}

const INDICES = [
  { ticker: 'SPY',  label: 'S&P 500' },
  { ticker: 'QQQ',  label: 'NASDAQ'  },
  { ticker: 'IWM',  label: 'Russell' },
  { ticker: 'DIA',  label: 'DOW'     },
]

function fmt(n: number) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function IndexCell({ q }: { q: IndexQuote }) {
  const up = q.change >= 0
  const color = up ? 'text-bullish' : 'text-bearish'
  const sign  = up ? '+' : ''

  return (
    <Link
      href={`/analysis/${q.ticker}`}
      className="flex items-center gap-2 px-4 border-r border-border last:border-r-0 hover:bg-bg-elevated transition-colors cursor-pointer"
    >
      <span className="text-[10px] font-semibold text-text-muted tracking-wider">{q.label}</span>
      <span className="num text-[11px] font-medium text-text-primary">{fmt(q.price)}</span>
      <span className={`num text-[10px] ${color}`}>
        {sign}{fmt(q.change)} ({sign}{q.changePct.toFixed(2)}%)
      </span>
    </Link>
  )
}

export function MarketStrip() {
  const [quotes, setQuotes] = useState<IndexQuote[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function fetchAll() {
      try {
        const results = await Promise.allSettled(
          INDICES.map(async ({ ticker, label }) => {
            const d = await fetchAPI<any>(`/market-quote?ticker=${ticker}&range=5d`)
            const change = d.currentPrice - d.previousClose
            const changePct = d.previousClose > 0 ? (change / d.previousClose) * 100 : 0
            return { ticker, label, price: d.currentPrice, change, changePct } as IndexQuote
          }),
        )

        if (cancelled) return

        const data = results
          .filter((r): r is PromiseFulfilledResult<IndexQuote> => r.status === 'fulfilled')
          .map(r => r.value)

        setQuotes(data)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchAll()
    const interval = setInterval(fetchAll, 5 * 60 * 1000) // refresh every 5 min
    return () => { cancelled = true; clearInterval(interval) }
  }, [])

  return (
    <div className="h-8 flex-shrink-0 flex items-center bg-bg-base border-b border-border overflow-x-auto">
      <button
        onClick={() => window.dispatchEvent(new CustomEvent('openGlobalSearch'))}
        title="Search (Ctrl+K)"
        className="h-full px-3 border-r border-border text-text-muted hover:text-accent hover:bg-bg-elevated transition-colors"
      >
        <Search className="w-3.5 h-3.5" />
      </button>
      <div className="flex items-center h-full flex-1 overflow-x-auto">
        {loading ? (
          <div className="px-4 text-[10px] text-text-muted tracking-wider animate-pulse">
            LOADING MARKET DATA…
          </div>
        ) : quotes.length === 0 ? (
          <div className="px-4 text-[10px] text-text-muted tracking-wider">
            MARKET DATA UNAVAILABLE
          </div>
        ) : (
          <div className="flex items-center h-full">
            {quotes.map(q => <IndexCell key={q.ticker} q={q} />)}
            <div className="px-4 flex items-center gap-1.5 text-[10px] text-text-muted">
              <span className="w-1.5 h-1.5 rounded-full bg-bullish blink" />
              LIVE
            </div>
          </div>
        )}
      </div>
      <div className="h-full flex items-center border-l border-border px-2 flex-shrink-0">
        <AuthStatus />
      </div>
    </div>
  )
}
