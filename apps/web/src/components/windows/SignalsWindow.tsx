'use client'

import React, { useEffect, useState } from 'react'
import { getSignals, type Signal } from '@/lib/api'
import { SignalTable } from '@/components/signals/signal-table'
import { SignalAccuracy } from '@/components/signals/SignalAccuracy'
import { Target, Activity } from 'lucide-react'
import { cn } from '@/lib/utils'

export function SignalsWindow() {
  const [signals, setSignals] = useState<Signal[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'feed' | 'performance'>('feed')

  const load = async () => {
    setLoading(true)
    try {
      const data = await getSignals({ limit: 50 })
      setSignals(data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (activeTab === 'feed') load()
  }, [activeTab])

  return (
    <div className="flex flex-col h-full bg-bg-base overflow-hidden">
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-10 border-b border-border bg-bg-secondary/30">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setActiveTab('feed')}
            className={cn(
              "flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors h-full px-2 border-b-2 border-transparent",
              activeTab === 'feed' ? "text-accent border-accent" : "text-text-muted hover:text-white"
            )}
          >
            <Activity size={12} /> Live Signal Feed
          </button>
          <button 
            onClick={() => setActiveTab('performance')}
            className={cn(
              "flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors h-full px-2 border-b-2 border-transparent",
              activeTab === 'performance' ? "text-accent border-accent" : "text-text-muted hover:text-white"
            )}
          >
            <Target size={12} /> Performance Analytics
          </button>
        </div>
        <div className="flex items-center gap-2">
          {activeTab === 'feed' && (
            <button onClick={load} className="text-[10px] font-bold text-accent hover:text-white transition-colors uppercase">↻ Refresh Feed</button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-auto custom-scrollbar p-4">
        {activeTab === 'feed' ? (
          <SignalTable signals={signals} />
        ) : (
          <SignalAccuracy />
        )}
      </div>
    </div>
  )
}
