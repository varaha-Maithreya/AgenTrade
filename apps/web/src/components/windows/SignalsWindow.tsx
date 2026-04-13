'use client'

import React, { useEffect, useState } from 'react'
import { getSignals, type Signal } from '@/lib/api'
import { SignalTable } from '@/components/signals/signal-table'

export function SignalsWindow() {
  const [signals, setSignals] = useState<Signal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(false)
    try {
      const data = await getSignals({ limit: 100 })
      setSignals(data)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-bg-base">
        <div className="text-[10px] text-text-muted uppercase tracking-widest animate-pulse">Loading Signals...</div>
      </div>
    )
  }
  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 bg-bg-base">
        <p className="text-xs text-text-muted">Failed to load signals</p>
        <button onClick={load} className="px-3 py-1 text-[10px] bg-accent text-white rounded-sm">Retry</button>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-bg-base">
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-8 border-b border-border">
        <span className="panel-label">Signal Feed</span>
        <div className="flex items-center gap-2">
          <span className="text-[9px] text-text-muted">{signals.length} signals (24h)</span>
          <button onClick={load} className="text-[9px] text-accent hover:text-white transition-colors">↻ Refresh</button>
        </div>
      </div>
      <div className="flex-1 overflow-auto custom-scrollbar p-3">
        <SignalTable signals={signals} />
      </div>
    </div>
  )
}
