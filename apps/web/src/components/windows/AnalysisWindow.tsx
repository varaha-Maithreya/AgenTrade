'use client'

import { useEffect, useMemo, useState } from 'react'
import { AnalysisWorkspace } from '@/components/analysis/AnalysisWorkspace'

interface Props {
  ticker?: string
}

export function AnalysisWindow({ ticker: initialTicker = 'AAPL' }: Props) {
  const [inputValue, setInputValue] = useState((initialTicker || 'AAPL').toUpperCase())
  const [currentTicker, setCurrentTicker] = useState((initialTicker || 'AAPL').toUpperCase())

  useEffect(() => {
    const next = (initialTicker || 'AAPL').toUpperCase()
    setInputValue(next)
    setCurrentTicker(next)
  }, [initialTicker])

  const analysisUrl = useMemo(() => `/analysis/${encodeURIComponent(currentTicker)}`, [currentTicker])
  const loadTicker = (nextTicker: string) => {
    const next = nextTicker.trim().toUpperCase()
    if (!next) return
    setInputValue(next)
    setCurrentTicker(next)
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    loadTicker(inputValue)
  }

  return (
    <div className="absolute inset-0 flex flex-col bg-bg-base overflow-hidden" data-analysis-window>
      <div className="shrink-0 flex items-center justify-between gap-3 px-3 py-2 border-b border-border bg-bg-secondary/30">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={inputValue}
            onChange={(event) => setInputValue(event.target.value.toUpperCase())}
            placeholder="TICKER"
            className="w-28 bg-bg-card border border-border text-text-primary text-sm font-mono px-2 py-1 rounded focus:outline-none focus:border-accent-blue uppercase tracking-widest"
            spellCheck={false}
          />
          <button
            type="submit"
            className="bg-accent border border-accent/90 text-white text-xs font-semibold px-2.5 py-1 rounded hover:brightness-110 transition-colors"
          >
            Load
          </button>
          <a
            href={analysisUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-text-muted hover:text-white transition-colors"
          >
            Open full page
          </a>
        </form>

        <div className="text-[11px] uppercase tracking-[0.2em] text-text-muted">
          Live Analysis: <span className="text-accent font-semibold">{currentTicker}</span>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        <AnalysisWorkspace ticker={currentTicker} embedded onTickerSelect={loadTicker} />
      </div>
    </div>
  )
}
