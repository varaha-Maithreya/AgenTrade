'use client'

import React, { useEffect, useState } from 'react'
import { getMacroAnalyses, triggerMacroAutoDetect, type MacroAnalysis } from '@/lib/api'
import MacroGlobe from './MacroGlobe'
import CausalGraph from './CausalGraph'

export function MacroWindow() {
  const [analyses, setAnalyses] = useState<MacroAnalysis[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [autoDetecting, setAutoDetecting] = useState(false)
  const [activeEvent, setActiveEvent] = useState<MacroAnalysis | null>(null)

  const load = async () => {
    setLoading(true)
    setError(false)
    try {
      const data = await getMacroAnalyses()
      setAnalyses(data)
      if (data.length > 0) {
        setActiveEvent(data[0])
      }
      
      // If no analyses, trigger background auto-detect
      if (data.length === 0) {
        setAutoDetecting(true)
        triggerMacroAutoDetect()
          .then(() => {
            setTimeout(async () => {
              try {
                const refreshed = await getMacroAnalyses()
                setAnalyses(refreshed)
                if (refreshed.length > 0) setActiveEvent(refreshed[0])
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
        <div className="text-[10px] text-text-muted uppercase tracking-widest animate-pulse">Initializing Geospatial Macro Intelligence...</div>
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
    <div className="h-full flex flex-col bg-bg-base overflow-hidden">
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-8 border-b border-border bg-bg-secondary/30">
        <span className="panel-label">Macro Intelligence System v4.0</span>
        <div className="flex items-center gap-2">
          <span className="text-[9px] text-text-muted">{analyses.length} Active Vectors</span>
          <button onClick={load} className="text-[9px] text-accent hover:text-white transition-colors">↻ Refresh</button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left Side: Globe + Causal Graph */}
        <div className="flex-1 flex flex-col border-r border-white/5">
          <div className="flex-[2] relative overflow-hidden bg-black/40">
            <MacroGlobe 
              analyses={analyses} 
              onEventClick={setActiveEvent} 
              activeEvent={activeEvent} 
            />
          </div>
          <div className="flex-1 border-t border-white/5 relative p-2 bg-bg-base/50">
            <CausalGraph eventTitle={activeEvent?.eventTitle || null} />
          </div>
        </div>

        {/* Right Side: Opportunity Discoverer Sidebar */}
        <div className="w-80 flex flex-col bg-bg-card/10">
          <div className="px-3 py-2 border-b border-white/5 bg-bg-elevated">
            <h3 className="text-[9px] font-black uppercase tracking-widest text-text-primary">Opportunity Discoverer</h3>
            <p className="text-[8px] text-text-muted mt-1">Causal Impact Analysis & Recommended Exposure</p>
          </div>
          
          <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-2">
            {analyses.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 gap-3 text-center">
                {autoDetecting ? (
                  <div className="text-[9px] text-text-muted uppercase tracking-widest animate-pulse">Running AI macro analysis...</div>
                ) : (
                  <button onClick={() => { setAutoDetecting(true); triggerMacroAutoDetect().then(() => setTimeout(() => load(), 8000)).catch(() => setAutoDetecting(false)) }} className="px-3 py-1 text-[10px] bg-accent/20 text-accent border border-accent/30 rounded-sm hover:bg-accent/30 transition-colors">Run Analysis Now</button>
                )}
              </div>
            ) : analyses.map((analysis) => (
              <MacroCard 
                key={analysis.id} 
                analysis={analysis} 
                isActive={activeEvent?.id === analysis.id}
                onClick={() => setActiveEvent(analysis)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function MacroCard({ analysis, isActive, onClick }: { analysis: MacroAnalysis, isActive: boolean, onClick: () => void }) {
  const severityColor =
    analysis.severity === 'critical' ? 'text-bearish border-bearish/40 bg-bearish/5' :
    analysis.severity === 'high' ? 'text-caution border-caution/40 bg-caution/5' :
    analysis.severity === 'medium' ? 'text-accent border-accent/40 bg-accent/5' :
    'text-text-muted border-border bg-bg-elevated'

  const borderGlow = isActive ? 'border-accent shadow-[0_0_10px_rgba(79,110,247,0.2)]' : 'border-transparent hover:border-white/10'

  return (
    <div 
      className={`border rounded-sm p-3 space-y-2 cursor-pointer transition-all bg-bg-elevated/50 ${borderGlow}`}
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          {analysis.severity && (
            <span className={`text-[8px] font-black uppercase tracking-widest px-1 py-0.5 rounded-sm border ${severityColor}`}>
              {analysis.severity}
            </span>
          )}
          {analysis.location && analysis.location.name && (
             <span className="text-[8px] text-text-muted uppercase font-mono bg-black/40 px-1 py-0.5 rounded-sm">
               📍 {analysis.location.name}
             </span>
          )}
        </div>
      </div>

      {analysis.eventTitle && (
        <p className={`text-[11px] font-bold leading-snug ${isActive ? 'text-white' : 'text-text-primary'}`}>
          {analysis.eventTitle}
        </p>
      )}

      {analysis.sectorImpacts && analysis.sectorImpacts.length > 0 && (
        <div className="pt-1">
          <p className="text-[8px] font-bold text-text-muted uppercase tracking-widest mb-1">Causal Opportunities</p>
          <div className="space-y-1">
            {analysis.sectorImpacts.slice(0, 3).map((s: any, i: number) => {
              const dirColor = s.direction === 'bullish' ? 'text-bullish' : s.direction === 'bearish' ? 'text-bearish' : 'text-text-muted'
              return (
                <div key={i} className="flex items-center justify-between text-[9px] bg-black/20 p-1 rounded-sm border border-white/5">
                  <span className="text-text-secondary">{s.sector}</span>
                  <div className="flex items-center gap-2">
                    <span className={`font-black uppercase ${dirColor}`}>{s.direction}</span>
                    {s.topPick && <span className="font-mono text-white bg-accent/20 px-1 rounded-sm">{s.topPick}</span>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
