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
    setLoading(true)
    setError(null)

    Promise.all(
      TABS.map(async (tab) => {
        const res = await fetch(`/api/market-quote?ticker=${tab}&range=1mo`)
        if (!res.ok) throw new Error(`Failed to fetch ${tab}`)
        const data: QuoteData = await res.json()
        return [tab, data] as [Tab, QuoteData]
      }),
    )
      .then((results) => {
        if (cancelled) return
        const map: Partial<Record<Tab, QuoteData>> = {}
        for (const [tab, data] of results) map[tab] = data
        setQuotes(map)
      })
      .catch((e) => {
        if (!cancelled) setError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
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
  const pad = (maxPrice - minPrice) * 0.15
  const yDomain: [number, number] = [
    Math.floor((minPrice - pad) * 100) / 100,
    Math.ceil((maxPrice + pad) * 100) / 100,
  ]

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-medium text-text-secondary">Major Indices</h2>
          <div className="flex gap-1">
            {TABS.map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1 text-xs rounded font-medium transition-colors ${
                  activeTab === tab
                    ? 'bg-accent/20 text-accent border border-accent/40'
                    : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary border border-transparent'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs tabular-nums">
          {loading ? (
            <span className="text-text-muted animate-pulse">Loading…</span>
          ) : error ? (
            <span className="text-red-400 text-xs">{error}</span>
          ) : (
            <>
              <span className="text-text-primary font-semibold text-sm">${currentPrice.toFixed(2)}</span>
              <span className={isUp ? 'text-green-400' : 'text-red-400'}>
                {isUp ? '+' : ''}{change.toFixed(2)} ({isUp ? '+' : ''}{changePct.toFixed(2)}%)
              </span>
              <span className="text-text-muted">1mo</span>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-[180px] flex items-center justify-center text-text-muted text-sm animate-pulse">
          Fetching market data…
        </div>
      ) : error || !data.length ? (
        <div className="h-[180px] flex items-center justify-center text-text-muted text-sm">
          {error ?? 'No data available'}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: '#6b7280', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              interval={6}
            />
            <YAxis
              domain={yDomain}
              tick={{ fill: '#6b7280', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => `$${v.toFixed(0)}`}
              width={48}
            />
            <Tooltip content={<PriceTooltip />} />
            <Area
              type="monotone"
              dataKey="price"
              stroke="#3b82f6"
              strokeWidth={2}
              fill="url(#priceGradient)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  )
}
