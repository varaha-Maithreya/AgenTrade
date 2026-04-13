'use client'

import { useState, useEffect } from 'react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import { getPricesChart, getPriceHistory, getStockQuote, getWebullBars, getWebullSnapshot } from '@/lib/api'

interface PricePoint {
  date: string
  price: number
}

interface QuoteData {
  ticker: string
  currentPrice: number
  previousClose: number
  data: PricePoint[]
}

const TABS = ['SPY', 'QQQ', 'IWM'] as const
type Tab = (typeof TABS)[number]

interface CustomTooltipProps {
  active?: boolean
  payload?: Array<{ value: number }>
  label?: string
}

function PriceTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-bg-tertiary border border-border rounded px-2 py-1 text-xs shadow-lg">
      <p className="text-text-secondary mb-0.5">{label}</p>
      <p className="text-accent tabular-nums font-semibold">${payload[0].value.toFixed(2)}</p>
    </div>
  )
}

export function MarketChart() {
  const [activeTab, setActiveTab] = useState<Tab>('SPY')
  const [quotes, setQuotes] = useState<Partial<Record<Tab, QuoteData>>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    const loadOne = async (tab: Tab): Promise<[Tab, QuoteData]> => {
      try {
        const primary = await getPricesChart(tab, 30)
        if (primary?.data?.length) {
          return [tab, primary as QuoteData]
        }
      } catch {
        // Fall through to Webull fallback
      }

      let bars: Array<{ timestamp: string; close: number }> = []
      let snap: Array<{ lastPrice: number }> = []

      try {
        ;[bars, snap] = await Promise.all([
          getWebullBars(tab, 'd', 60),
          getWebullSnapshot([tab]),
        ])
      } catch {
        // fallback below
      }

      if (!bars?.length) {
        const [history, quote] = await Promise.all([
          getPriceHistory(tab, 30),
          getStockQuote(tab),
        ])

        if (!history?.length) {
          throw new Error(`No market data available for ${tab}`)
        }

        const mapped = history
          .map((h) => ({
            date: new Date(h.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            price: h.close ?? h.price,
          }))
          .filter((p) => Number.isFinite(p.price))

        const currentPrice = quote?.price ?? mapped[mapped.length - 1].price
        const previousClose = quote?.prevClose ?? (mapped.length > 1 ? mapped[mapped.length - 2].price : currentPrice)

        return [
          tab,
          {
            ticker: tab,
            currentPrice,
            previousClose,
            data: mapped,
          },
        ]
      }

      const series = bars
        .map((b) => ({
          date: new Date(b.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          price: b.close,
        }))
        .filter((p) => Number.isFinite(p.price))

      if (!series.length) {
        throw new Error(`Webull bars returned empty series for ${tab}`)
      }

      const currentPrice = snap?.[0]?.lastPrice ?? series[series.length - 1].price
      const previousClose = series.length > 1 ? series[series.length - 2].price : currentPrice

      return [
        tab,
        {
          ticker: tab,
          currentPrice,
          previousClose,
          data: series,
        },
      ]
    }

    const loadAll = async (showLoading: boolean) => {
      if (showLoading) setLoading(true)
      setError(null)

      const results = await Promise.allSettled(TABS.map((tab) => loadOne(tab)))
      if (cancelled) return

      const map: Partial<Record<Tab, QuoteData>> = {}
      const failures: string[] = []

      for (const r of results) {
        if (r.status === 'fulfilled') {
          const [tab, payload] = r.value
          map[tab] = payload
        } else {
          failures.push(r.reason?.message || 'data source failure')
        }
      }

      if (Object.keys(map).length) {
        setQuotes(map)
      } else {
        setError(failures[0] || 'Unable to fetch market chart data')
      }

      setLoading(false)
    }

    void loadAll(true)
    const retryTimer = window.setInterval(() => {
      void loadAll(false)
    }, 20000)

    return () => {
      cancelled = true
      window.clearInterval(retryTimer)
    }
  }, [])

  const quote = quotes[activeTab]
  const data = quote?.data ?? []
  const prices = data.map((d) => d.price)
  const currentPrice = quote?.currentPrice ?? 0
  const prevClose = quote?.previousClose ?? 0
  const change = currentPrice - prevClose
  const changePct = prevClose > 0 ? (change / prevClose) * 100 : 0
  const isUp = change >= 0

  const minPrice = prices.length ? Math.min(...prices) : 0
  const maxPrice = prices.length ? Math.max(...prices) : 1
  const pad = (maxPrice - minPrice) * 0.1
  const yDomain: [number, number] = [
    Math.floor((minPrice - pad) * 100) / 100,
    Math.ceil((maxPrice + pad) * 100) / 100,
  ]

  return (
    <div className="flex flex-col h-full bg-bg-base">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border-subtle bg-bg-secondary/30">
        <div className="flex items-center gap-3">
          <div className="flex gap-px bg-border-subtle p-px">
            {TABS.map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-2 py-0.5 text-[9px] font-bold transition-colors ${
                  activeTab === tab
                    ? 'bg-accent text-white'
                    : 'bg-bg-primary text-text-muted hover:text-text-secondary'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 text-[10px] tabular-nums font-mono">
          {loading ? (
            <span className="text-text-muted animate-pulse">SYNCING…</span>
          ) : error ? (
            <span className="text-bearish">{error}</span>
          ) : (
            <>
              <span className="text-text-primary font-bold">${currentPrice.toFixed(2)}</span>
              <span className={isUp ? 'text-bullish' : 'text-bearish'}>
                {isUp ? '+' : ''}{change.toFixed(2)} ({isUp ? '+' : ''}{changePct.toFixed(2)}%)
              </span>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 pt-2">
        {loading ? (
          <div className="h-full flex items-center justify-center text-text-muted text-[10px] uppercase tracking-widest animate-pulse">
            Loading market stream…
          </div>
        ) : error || !data.length ? (
          <div className="h-full flex items-center justify-center text-text-muted text-[10px] uppercase">
            {error ?? 'Data unavailable'}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
              <defs>
                <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={isUp ? '#00e699' : '#ff4d4d'} stopOpacity={0.15} />
                  <stop offset="95%" stopColor={isUp ? '#00e699' : '#ff4d4d'} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 2" stroke="rgba(255,255,255,0.03)" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: '#5a5a75', fontSize: 8, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={30}
              />
              <YAxis
                domain={yDomain}
                tick={{ fill: '#5a5a75', fontSize: 8, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => v.toFixed(0)}
                width={40}
              />
              <Tooltip content={<PriceTooltip />} cursor={{ stroke: 'var(--color-border)', strokeWidth: 1 }} />
              <Area
                type="monotone"
                dataKey="price"
                stroke={isUp ? '#00e699' : '#ff4d4d'}
                strokeWidth={1.5}
                fill="url(#priceGradient)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
