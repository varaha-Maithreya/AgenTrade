'use client'

import React, { useEffect, useState } from 'react'
import { getMacroAnalyses, triggerMacroAutoDetect, type MacroAnalysis } from '@/lib/api'

export function MacroWindow() {
  const [analyses, setAnalyses] = useState<MacroAnalysis[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [autoDetecting, setAutoDetecting] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(false)
    try {
      const data = await getMacroAnalyses()
      setAnalyses(data)
      // If no analyses, trigger background auto-detect
      if (data.length === 0) {
        setAutoDetecting(true)
        triggerMacroAutoDetect()
          .then(() => {
            // Re-fetch after 8s to see if analyses were generated
            setTimeout(async () => {
              try {
                const refreshed = await getMacroAnalyses()
                setAnalyses(refreshed)
              } catch { /* silent */ }
              setAutoDetecting(false)
            }, 8000)
          })
          .catch(() => setAutoDetecting(false))
      }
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
        <div className="text-[10px] text-text-muted uppercase tracking-widest animate-pulse">Loading Macro Intel...</div>
      </div>
    )
  }
  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 bg-bg-base">
        <p className="text-xs text-text-muted">Failed to load macro data</p>
        <button onClick={load} className="px-3 py-1 text-[10px] bg-accent text-white rounded-sm">Retry</button>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-bg-base">
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-8 border-b border-border">
        <span className="panel-label">Macro Intelligence</span>
        <div className="flex items-center gap-2">
          <span className="text-[9px] text-text-muted">{analyses.length} analyses</span>
          <button onClick={load} className="text-[9px] text-accent hover:text-white transition-colors">↻ Refresh</button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-3">
        {analyses.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-40 gap-3">
            {autoDetecting ? (
              <>
                <div className="text-[10px] text-text-muted uppercase tracking-widest animate-pulse">
                  Running AI macro analysis...
                </div>
                <p className="text-[10px] text-text-muted text-center">
                  Gemini is classifying recent news events and building causal chains.
                  <br />Results will appear in ~8 seconds.
                </p>
              </>
            ) : (
              <>
                <p className="text-xs text-text-secondary">No macro analyses available.</p>
                <p className="text-[10px] text-text-muted text-center">
                  Macro intelligence generates automatically from ingested news.
                  <br />Trigger a news ingest or wait for the next scheduled run.
                </p>
                <button
                  onClick={() => { setAutoDetecting(true); triggerMacroAutoDetect().then(() => setTimeout(() => load(), 8000)).catch(() => setAutoDetecting(false)) }}
                  className="px-3 py-1 text-[10px] bg-accent/20 text-accent border border-accent/30 rounded-sm hover:bg-accent/30 transition-colors"
                >
                  Run Analysis Now
                </button>
              </>
            )}
          </div>
        ) : analyses.map((analysis, idx) => (
          <MacroCard key={analysis.id ?? idx} analysis={analysis} />
        ))}
      </div>
    </div>
  )
}

function MacroCard({ analysis }: { analysis: MacroAnalysis }) {
  const severityColor =
    analysis.severity === 'critical' ? 'text-bearish border-bearish/40 bg-bearish/5' :
    analysis.severity === 'high' ? 'text-caution border-caution/40 bg-caution/5' :
    analysis.severity === 'medium' ? 'text-accent border-accent/40 bg-accent/5' :
    'text-text-muted border-border bg-bg-elevated'

  return (
    <div className={`border rounded-sm p-3 space-y-2 ${severityColor}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          {analysis.severity && (
            <span className={`text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-sm border ${severityColor}`}>
              {analysis.severity}
            </span>
          )}
          {analysis.eventType && analysis.eventType !== 'unknown' && (
            <span className="text-[9px] text-text-muted uppercase tracking-wider">{analysis.eventType}</span>
          )}
        </div>
      </div>

      {analysis.title && (
        <p className="text-[12px] font-semibold text-text-primary leading-snug">{analysis.title}</p>
      )}

      {analysis.summary && (
        <p className="text-[11px] text-text-secondary leading-relaxed">{analysis.summary}</p>
      )}

      {analysis.causalSteps && analysis.causalSteps.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-white/5">
          <p className="text-[9px] font-bold text-text-muted uppercase tracking-widest">Causal Chain</p>
          <div className="flex flex-wrap items-center gap-1">
            {analysis.causalSteps.map((step: any, i: number) => (
              <React.Fragment key={i}>
                <span className="text-[10px] text-text-secondary bg-bg-elevated px-1.5 py-0.5 rounded-sm border border-border">
                  {typeof step === 'string' ? step : step.description ?? step.event ?? JSON.stringify(step)}
                </span>
                {i < analysis.causalSteps.length - 1 && (
                  <span className="text-[10px] text-text-muted">→</span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {analysis.sectorImpacts && analysis.sectorImpacts.length > 0 && (
        <div className="flex items-center gap-1 pt-1">
          <span className="text-[9px] text-text-muted uppercase tracking-wider shrink-0">Sectors:</span>
          <div className="flex flex-wrap gap-1">
            {analysis.sectorImpacts.slice(0, 5).map((s: any, i: number) => (
              <span key={i} className="text-[9px] bg-bg-elevated border border-border text-text-secondary px-1 py-0.5 rounded-sm">
                {typeof s === 'string' ? s : s.sector ?? JSON.stringify(s)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
