'use client'

import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { TrendingUp, TrendingDown, BarChart2, BarChart3, Search, RefreshCw, ChevronRight, Star, Zap, Activity, Target, DollarSign, Calendar, Flame, ArrowUpRight, ArrowDownRight, Moon, Sunrise } from 'lucide-react'
import Link from 'next/link'
import { cn, formatPrice, formatScore, scoreColor, scoreBgColor, changeColor } from '@/lib/utils'
import {
  getScreenerGainers,
  getScreenerLosers,
  getScreener52wHighs,
  getScreener52wLows,
  getScreenerEarnings,
  getScreenerAnalystPicks,
  getScreenerHighIV,
  getScreenerOptionsVolume,
  getScreenerHighDividend,
  getScreenerHighVolume,
  getScreenerPreMarket,
  getScreenerAfterHours,
  getScreenerPreMarketVolume,
  getScreenerAfterHoursVolume,
  type ScreenerRow,
  type MultiFactorEntry,
  swrFetcher,
} from '@/lib/api'

interface Section {
  id:    string
  title: string
  icon:  React.ReactNode
  description: string
  endpoint: string
  emptyMsg: string
  extraCol?: { key: string; label: string; color?: (val: string | number) => string }
}

const SECTIONS: Section[] = [
  {
    id: 'gainers', title: 'Daily Gainers', icon: <TrendingUp className="w-4 h-4" />,
    description: "Top movers up today",
    endpoint: '/api/screener/gainers',
    emptyMsg: 'No movers yet — market may be closed.',
  },
  {
    id: 'losers', title: 'Daily Losers', icon: <TrendingDown className="w-4 h-4" />,
    description: "Biggest decliners today",
    endpoint: '/api/screener/losers',
    emptyMsg: 'No losers data yet.',
  },
  {
    id: 'highs', title: 'New 52-Week Highs', icon: <ArrowUpRight className="w-4 h-4" />,
    description: "At or near 52-week peak",
    endpoint: '/api/screener/52w-highs',
    emptyMsg: 'No stocks at 52-week highs.',
    extraCol: { key: 'week52High', label: '52W High', color: () => 'text-[var(--bullish)]' },
  },
  {
    id: 'lows', title: 'New 52-Week Lows', icon: <ArrowDownRight className="w-4 h-4" />,
    description: "At or near 52-week floor",
    endpoint: '/api/screener/52w-lows',
    emptyMsg: 'No stocks at 52-week lows.',
    extraCol: { key: 'week52Low', label: '52W Low', color: () => 'text-[var(--bearish)]' },
  },
  {
    id: 'earnings', title: 'Upcoming Earnings', icon: <Calendar className="w-4 h-4" />,
    description: "Reporting in next 14 days",
    endpoint: '/api/screener/earnings',
    emptyMsg: 'No upcoming earnings in range.',
    extraCol: { key: 'earningsDate', label: 'Reports' },
  },
  {
    id: 'picks', title: 'Analyst Picks', icon: <Star className="w-4 h-4" />,
    description: "Top STRONG BUY signals (multi-factor)",
    endpoint: '/api/screener/analyst-picks',
    emptyMsg: 'No strong buy signals. Run full analysis first.',
    extraCol: { key: 'confidence', label: 'Confidence', color: () => 'text-[var(--accent)]' },
  },
  {
    id: 'iv', title: 'High Beta Stocks', icon: <Activity className="w-4 h-4" />,
    description: "Volatile stocks with beta > 1.5",
    endpoint: '/api/screener/high-iv',
    emptyMsg: 'No high beta stocks found.',
    extraCol: { key: 'beta', label: 'Beta', color: (v) => Number(v) > 2 ? 'text-[var(--bearish)]' : 'text-[var(--caution)]' },
  },
  {
    id: 'optvol', title: 'Top Dividend Stocks', icon: <Flame className="w-4 h-4" />,
    description: "Large-cap dividend payers ranked by annual yield",
    endpoint: '/api/screener/options-volume',
    emptyMsg: 'No dividend stocks found.',
    extraCol: { key: 'dividend', label: 'Div $', color: () => 'text-[var(--bullish)]' },
  },
  {
    id: 'dividend', title: 'Value Stocks (Dividend)', icon: <DollarSign className="w-4 h-4" />,
    description: "Dividend-paying value stocks sorted by yield",
    endpoint: '/api/screener/dividend',
    emptyMsg: 'No dividend value stocks found.',
    extraCol: { key: 'dividend', label: 'Div $', color: () => 'text-[var(--bullish)]' },
  },
  {
    id: 'volume', title: 'Most Active Today', icon: <BarChart2 className="w-4 h-4" />,
    description: "Highest trading volume right now",
    endpoint: '/api/screener/volume',
    emptyMsg: 'No active stocks — market may be closed.',
    extraCol: { key: 'volumeRatio', label: 'Volume', color: () => 'text-[var(--text-muted)]' },
  },
  {
    id: 'premarket', title: 'Pre-Market Movers', icon: <Sunrise className="w-4 h-4" />,
    description: "Active before 9:30am ET — empty during regular hours",
    endpoint: '/api/screener/premarket',
    emptyMsg: 'No pre-market data — only available before market open.',
    extraCol: { key: 'preMarketPrice', label: 'Pre Mkt', color: (v) => Number(v) > 0 ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]' },
  },
  {
    id: 'afterhours', title: 'After-Hours Movers', icon: <Moon className="w-4 h-4" />,
    description: "Active after 4pm ET — empty during regular hours",
    endpoint: '/api/screener/afterhours',
    emptyMsg: 'No after-hours data — only available after market close.',
    extraCol: { key: 'postMarketPrice', label: 'AH Price', color: (v) => Number(v) > 0 ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]' },
  },
  {
    id: 'premarket-volume', title: 'Most Active Pre-Market', icon: <BarChart3 className="w-4 h-4" />,
    description: "Highest session volume before 9:30am ET",
    endpoint: '/api/screener/premarket-volume',
    emptyMsg: 'No pre-market volume data — only available before market open.',
    extraCol: { key: 'preMarketPrice', label: 'Pre Mkt', color: (v) => Number(v) > 0 ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]' },
  },
  {
    id: 'afterhours-volume', title: 'Most Active After-Hours', icon: <BarChart3 className="w-4 h-4" />,
    description: "Highest session volume after 4pm ET",
    endpoint: '/api/screener/afterhours-volume',
    emptyMsg: 'No after-hours volume data — only available after market close.',
    extraCol: { key: 'postMarketPrice', label: 'AH Price', color: (v) => Number(v) > 0 ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]' },
  },
]

function ChangePill({ changePct }: { changePct: number }) {
  const isPos = changePct >= 0
  return (
    <span className={cn(
      'inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded num',
      isPos ? 'bg-[var(--bullish)]/15 text-[var(--bullish)]' : 'bg-[var(--bearish)]/15 text-[var(--bearish)]',
    )}>
      {isPos ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
      {isPos ? '+' : ''}{changePct?.toFixed(2)}%
    </span>
  )
}

function SectionCard({
  section,
  onTickerClick,
}: {
  section: Section
  onTickerClick: (ticker: string) => void
}) {
  const [rows, setRows]         = useState<ScreenerRow[]>([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState(false)
  const [expanded, setExpanded] = useState(false)

  const getterMap: Record<string, (limit: number) => Promise<ScreenerRow[]>> = {
    'gainers': getScreenerGainers,
    'losers': getScreenerLosers,
    'highs': getScreener52wHighs,
    'lows': getScreener52wLows,
    'earnings': getScreenerEarnings,
    'picks': getScreenerAnalystPicks,
    'iv': getScreenerHighIV,
    'optvol': getScreenerOptionsVolume,
    'dividend': getScreenerHighDividend,
    'volume': getScreenerHighVolume,
    'premarket': getScreenerPreMarket,
    'afterhours': getScreenerAfterHours,
    'premarket-volume': getScreenerPreMarketVolume,
    'afterhours-volume': getScreenerAfterHoursVolume,
  }

  useEffect(() => {
    const getter = getterMap[section.id]
    if (!getter) {
      setError(true)
      setLoading(false)
      return
    }

    getter(10)
      .then(d => { setRows(Array.isArray(d) ? d : []); setLoading(false) })
      .catch(err => { 
        console.error(`Failed to load ${section.id}:`, err)
        setError(true)
        setLoading(false) 
      })
  }, [section.id])

  const displayed = expanded ? rows : rows.slice(0, 10)

  return (
    <div className="bg-[var(--bg-card,var(--bg-secondary))] border border-[var(--border)] rounded-sm overflow-hidden flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[var(--border)] bg-[var(--bg-secondary)]">
        <span className="text-[var(--text-muted)]">{section.icon}</span>
        <div className="flex-1">
          <p className="text-xs font-semibold text-[var(--text-primary)]">{section.title}</p>
          <p className="text-[10px] text-[var(--text-muted)]">{section.description}</p>
        </div>
        {rows.length > 10 && (
          <button
            onClick={() => setExpanded(x => !x)}
            className="text-[10px] text-[var(--accent)] hover:underline flex items-center gap-0.5"
          >
            {expanded ? 'Less' : `+${rows.length - 10} more`} <ChevronRight className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')} />
          </button>
        )}
      </div>

      {/* Rows */}
      <div className="flex-1">
        {loading && (
          <div className="flex flex-col gap-1.5 p-2">
            {[1,2,3].map(i => <div key={i} className="h-7 bg-[var(--bg-elevated)] rounded animate-pulse" />)}
          </div>
        )}
        {!loading && !error && rows.length === 0 && (
          <p className="px-4 py-4 text-[11px] text-[var(--text-muted)] text-center">{section.emptyMsg}</p>
        )}
        {!loading && error && (
          <p className="px-4 py-4 text-[11px] text-[var(--bearish)] text-center">Failed to load</p>
        )}
        {!loading && !error && rows.length > 0 && (
          <div className="divide-y divide-[var(--border-subtle,var(--border))]">
            {displayed.map((row, i) => {
              const extraVal = section.extraCol ? row.extra?.[section.extraCol.key] : null
              const extraColor = section.extraCol?.color ? section.extraCol.color(extraVal as string | number) : 'text-[var(--text-secondary)]'
              
              // Determine how to format extra value based on section type
              let formattedExtraVal: React.ReactNode = extraVal
              
              if (section.extraCol?.key === 'iv' && typeof extraVal === 'number') {
                // IV: 25.3 (number) → display as "25.3%"
                formattedExtraVal = `${extraVal.toFixed(1)}%`
              } else if (section.extraCol?.key === 'optionsVolume' && typeof extraVal === 'number') {
                // Options Volume: 1234567 (number) → display as "1,234,567"
                formattedExtraVal = Number(extraVal).toLocaleString()
              } else if (section.extraCol?.key === 'pegRatio' && typeof extraVal === 'number') {
                // PEG Ratio: 1.35 (number) → display as "1.35"
                formattedExtraVal = extraVal.toFixed(2)
              } else if (section.extraCol?.key === 'peRatio' && typeof extraVal === 'string') {
                // P/E Ratio: "12.5" → display as is
                formattedExtraVal = extraVal
              } else if (section.extraCol?.key === 'volumeRatio' && typeof extraVal === 'string') {
                // Volume Ratio: "2.45" → display as "2.45x"
                formattedExtraVal = `${extraVal}x`
              }
              
              return (
                <div
                  key={row.ticker + i}
                  className="flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--bg-hover,var(--bg-elevated))] transition-colors cursor-pointer group"
                  onClick={() => onTickerClick(row.ticker)}
                >
                  <span className="text-[10px] text-[var(--text-muted)] w-4 flex-shrink-0 tabular-nums">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <span className="text-[11px] font-bold text-[var(--accent)] group-hover:underline">{row.ticker}</span>
                    <span className="text-[10px] text-[var(--text-muted)] ml-1.5 truncate hidden sm:inline">{row.name}</span>
                  </div>
                  {section.extraCol && formattedExtraVal != null && (
                    <span className={cn('text-[10px] font-medium num flex-shrink-0', extraColor)}>
                      {formattedExtraVal}
                    </span>
                  )}
                  {row.score != null && (
                    <span className={cn('text-[10px] font-bold num flex-shrink-0', scoreColor(row.score))}>{formatScore(row.score)}</span>
                  )}
                  <span className="text-[10px] font-medium num text-[var(--text-primary)] flex-shrink-0">{formatPrice(row.price)}</span>
                  <ChangePill changePct={row.changePct} />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function MultiFactorScreener({ onTickerClick }: { onTickerClick: (ticker: string) => void }) {
  const [entries, setEntries] = useState<MultiFactorEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch]   = useState('')

  useEffect(() => {
    swrFetcher('/analysis/top/multifactor')
      .then(d => { setEntries(Array.isArray(d) ? d : []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  const filtered = entries.filter(e =>
    !search || e.ticker.includes(search.toUpperCase()) || e.companyName?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="border border-[var(--border)] rounded-sm overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border)] bg-[var(--bg-secondary)]">
        <Zap className="w-4 h-4 text-[var(--accent)]" />
        <div className="flex-1">
          <p className="text-xs font-semibold text-[var(--text-primary)]">Multi-Factor Screener</p>
          <p className="text-[10px] text-[var(--text-muted)]">News 30% · Technical 25% · Volume 15% · Candle 15% · Valuation 15%</p>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter..."
            className="pl-7 pr-3 py-1 text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] w-36"
          />
        </div>
      </div>

      {/* Column headers */}
      <div className="grid grid-cols-12 gap-2 px-4 py-2 text-[10px] font-medium text-[var(--text-muted)] border-b border-[var(--border)] bg-[var(--bg-secondary)]">
        <div className="col-span-1">RANK</div>
        <div className="col-span-2">TICKER</div>
        <div className="col-span-4">COMPANY</div>
        <div className="col-span-2 text-right">SCORE</div>
        <div className="col-span-1 text-right">CONF</div>
        <div className="col-span-2 text-right">SIGNAL</div>
      </div>

      <div className="divide-y divide-[var(--border-subtle,var(--border))]">
        {loading && (
          [1,2,3,4,5].map(i => (
            <div key={i} className="px-4 py-2.5 flex gap-3">
              <div className="h-4 bg-[var(--bg-elevated)] rounded w-6 animate-pulse" />
              <div className="h-4 bg-[var(--bg-elevated)] rounded w-12 animate-pulse" />
              <div className="h-4 bg-[var(--bg-elevated)] rounded flex-1 animate-pulse" />
            </div>
          ))
        )}
        {!loading && filtered.map((entry, i) => (
          <div
            key={entry.ticker}
            onClick={() => onTickerClick(entry.ticker)}
            className="grid grid-cols-12 gap-2 px-4 py-2 text-xs hover:bg-[var(--bg-hover,var(--bg-elevated))] transition-colors items-center cursor-pointer"
          >
            <div className="col-span-1 text-[var(--text-muted)] tabular-nums font-bold">{i + 1}</div>
            <div className="col-span-2 font-bold text-[var(--accent)] hover:underline">{entry.ticker}</div>
            <div className="col-span-4 text-[var(--text-secondary)] truncate text-[11px]">{entry.companyName}</div>
            <div className="col-span-2 text-right">
              <span className={cn('text-sm font-bold tabular-nums', scoreColor(entry.finalScore))}>
                {formatScore(entry.finalScore)}
              </span>
            </div>
            <div className="col-span-1 text-right text-[var(--text-muted)] tabular-nums">
              {(entry.confidence * 100).toFixed(0)}%
            </div>
            <div className="col-span-2 text-right">
              <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded border', scoreBgColor(entry.finalScore))}>
                {entry.label}
              </span>
            </div>
          </div>
        ))}
        {!loading && filtered.length === 0 && (
          <div className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
            {entries.length === 0
              ? 'No scores yet. Run: POST /api/trigger/full-analysis'
              : 'No matches for "' + search + '"'}
          </div>
        )}
      </div>
    </div>
  )
}

export default function ScreenerPage() {
  const router = useRouter()
  const [activeTicker, setActiveTicker] = useState<string | null>(null)
  const [refreshKey, setRefreshKey]     = useState(0)

  // Try to use global TickerDrawer context if available
  const handleTickerClick = (ticker: string) => {
    // Navigate to analysis page
    router.push('/analysis/' + ticker)
  }

  return (
    <div className="p-4 space-y-5">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">Market Discoverer</h1>
          <p className="text-xs text-[var(--text-muted)]">Live screeners · analyst picks · smart filters · multi-factor ranking</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setRefreshKey(k => k + 1)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium border border-[var(--border)] rounded-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Discovery grid — 2 columns */}
      <div key={refreshKey} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {SECTIONS.map(section => (
          <SectionCard
            key={section.id}
            section={section}
            onTickerClick={handleTickerClick}
          />
        ))}
      </div>

      {/* Divider */}
      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-[var(--border)]" />
        <span className="text-[10px] text-[var(--text-muted)] font-medium tracking-widest uppercase">Multi-Factor Screener</span>
        <div className="flex-1 h-px bg-[var(--border)]" />
      </div>

      {/* Multi-factor screener at bottom */}
      <MultiFactorScreener onTickerClick={handleTickerClick} />
    </div>
  )
}
