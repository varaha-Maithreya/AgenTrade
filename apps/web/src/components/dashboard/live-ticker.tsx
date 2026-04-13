'use client'

import { useEffect, useState } from 'react'
import { scoreColor, formatScore } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'

interface LiveSignal {
  id: string
  ticker: string
  score: number
  label: string
  headline: string
  companyName: string
  generatedAt: string
}

export function LiveTicker() {
  const [signals, setSignals] = useState<LiveSignal[]>([])
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    const eventSource = new EventSource('/api/stream/signals')

    eventSource.onopen = () => setConnected(true)
    eventSource.onerror = () => setConnected(false)

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        if (data.type === 'signals' && data.signals?.length) {
          setSignals(prev => {
            const combined = [...data.signals, ...prev]
            // Keep only last 50, deduplicate by id
            const seen = new Set<string>()
            return combined.filter(s => {
              if (seen.has(s.id)) return false
              seen.add(s.id)
              return true
            }).slice(0, 50)
          })
        }
      } catch {
        // ignore parse errors
      }
    }

    return () => eventSource.close()
  }, [])

  if (!signals.length) return null

  return (
    <div className="bg-bg-card border border-border rounded-lg">
      <div className="flex items-center justify-between px-4 py-2 border-b border-border">
        <div className="flex items-center gap-2">
          <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-bullish animate-pulse' : 'bg-bearish'}`} />
          <span className="text-[10px] font-medium text-text-muted">LIVE SIGNALS</span>
        </div>
      </div>
      <div className="divide-y divide-border-subtle max-h-48 overflow-y-auto">
        {signals.slice(0, 10).map(signal => (
          <button
            key={signal.id}
            onClick={() => dispatchOpenWindow('ANALYSIS', `Analysis: ${signal.ticker}`, { ticker: signal.ticker })}
            className="flex items-center gap-2 px-4 py-1.5 hover:bg-bg-hover transition-colors w-full text-left"
          >
            <span className={`text-xs font-bold tabular-nums ${scoreColor(signal.score)}`}>
              {formatScore(signal.score)}
            </span>
            <span className="text-xs font-bold text-accent">{signal.ticker}</span>
            <span className="text-[10px] text-text-muted truncate flex-1">{signal.headline}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
