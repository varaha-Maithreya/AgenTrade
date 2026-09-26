'use client'

import { useEffect, useId, useState } from 'react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import { getPricesChart } from '@/lib/api'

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

function formatAxisDate(raw: string | undefined): string {
  if (!raw) return ''
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : raw)
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
}

function PriceTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-bg-tertiary border border-border rounded px-2 py-1 text-xs shadow-lg">
      <p className="text-text-secondary mb-0.5">{formatAxisDate(label)}</p>
      <p className="text-accent tabular-nums font-semibold">${payload[0].value.toFixed(2)}</p>
    </div>
  )
}

export function MarketChart() {
  const gradientId = `market-chart-fill-${useId().replace(/:/g, '')}`
  const [activeTab, setActiveTab] = useState<Tab>('SPY')
  const [quotes, setQuotes] = useState<Partial<Record<Tab, QuoteData>>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    const loadAll = async () => {
      setLoading(true)
      setError(null)

      const results = await Promise.allSettled(
        TABS.map(tab => getPricesChart(tab, 30).then(data => [tab, data] as [Tab, QuoteData]))
      )

      if (cancelled) return

      const map: Partial<Record<Tab, QuoteData>> = {}
      let firstError: string | null = null

      for (const r of results) {
        if (r.status === 'fulfilled') {
          const [tab, payload] = r.value
          if (payload?.data?.length) {
            map[tab] = payload
          }
        } else if (!firstError) {
          firstError = r.reason?.message || 'Failed to fetch market data'
        }
      }

      if (Object.keys(map).length > 0) {
        setQuotes(map)
      } else {
        setError(firstError || 'Market data unavailable')
      }

      setLoading(false)
    }

    void loadAll()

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
  const pad = Math.max((maxPrice - minPrice) * 0.1, maxPrice * 0.002)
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

      <div className="flex-1 min-h-0 relative overflow-hidden">
        <div className="absolute inset-0 pt-2">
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
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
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
                tickFormatter={formatAxisDate}
              />
              <YAxis
                domain={yDomain}
                tick={{ fill: '#5a5a75', fontSize: 8, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => (maxPrice - minPrice < 10 ? v.toFixed(1) : v.toFixed(0))}
                width={44}
              />
              <Tooltip content={<PriceTooltip />} cursor={{ stroke: 'var(--color-border)', strokeWidth: 1 }} />
              <Area
                type="monotone"
                dataKey="price"
                stroke={isUp ? '#00e699' : '#ff4d4d'}
                strokeWidth={1.5}
                fill={`url(#${gradientId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
        </div>
      </div>
    </div>
  )
}
