'use client'

import React, { useEffect, useState, useMemo } from 'react'
import { getMacroAnalyses, getMacroNodes, triggerMacroAutoDetect, type MacroAnalysis } from '@/lib/api'
import MacroGlobe from './MacroGlobe'
import MacroMap from './MacroMap'
import CausalGraph from './CausalGraph'

export function MacroWindow() {
  const [analyses, setAnalyses] = useState<MacroAnalysis[]>([])
  const [geoNodes, setGeoNodes] = useState<MacroAnalysis[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [autoDetecting, setAutoDetecting] = useState(false)
  const [activeEvent, setActiveEvent] = useState<MacroAnalysis | null>(null)
  const [mapBounds, setMapBounds] = useState<{ minLat: number, maxLat: number, minLon: number, maxLon: number } | null>(null)

  const load = async () => {
    setLoading(true)
    setError(false)
    try {
      const [analysesData, nodesData] = await Promise.all([
        getMacroAnalyses(50),
        getMacroNodes(168) // Last 7 days of all geo-tagged news
      ])
      
      setAnalyses(analysesData)
      setGeoNodes(nodesData)
      
      if (analysesData.length > 0) {
        setActiveEvent(analysesData[0])
      }
      
      // If no analyses, trigger background auto-detect
      if (analysesData.length === 0) {
        setAutoDetecting(true)
        triggerMacroAutoDetect()
          .then(() => {
            setTimeout(async () => {
              try {
                const refreshed = await getMacroAnalyses(50)
                setAnalyses(refreshed)
                if (refreshed.length > 0) setActiveEvent(refreshed[0])
              } catch { /* silent */ }
              setAutoDetecting(false)
            }, 8000)
          })
          .catch(() => setAutoDetecting(false))
      }
    } catch (err) {
      console.error('Macro data load failed:', err)
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const filteredAnalyses = useMemo(() => {
    if (!mapBounds) return analyses
    return analyses.filter(a => {
      if (!a.location) return true
      const lat = a.location?.lat
      const lon = a.location?.lon
      if (lat == null || lon == null) return false
      return (
        lat >= mapBounds.minLat &&
        lat <= mapBounds.maxLat &&
        lon >= mapBounds.minLon &&
        lon <= mapBounds.maxLon
      )
    })
  }, [analyses, mapBounds])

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
          <span className="text-[9px] text-text-muted">{filteredAnalyses.length} / {analyses.length} Active Vectors | {geoNodes.length} Raw Nodes</span>
          <button onClick={load} className="text-[9px] text-accent hover:text-white transition-colors">↻ Refresh</button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left Side: Globe + Causal Graph */}
        <div className="flex-1 flex flex-col border-r border-white/5">
          <div className="flex-[2] relative overflow-hidden bg-black/40">
            <MacroMap 
              analyses={[...analyses, ...geoNodes]} 
              onEventClick={setActiveEvent} 
              activeEvent={activeEvent}
              onBoundsChange={setMapBounds}
            />
          </div>
          <div className="flex-1 border-t border-white/5 relative p-2 bg-bg-base/50">
            <CausalGraph eventTitle={activeEvent?.eventTitle || activeEvent?.title || null} />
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
            ) : filteredAnalyses.map((analysis) => (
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

  const borderGlow = isActive ? 'border-accent shadow-[0_0_15px_rgba(79,110,247,0.3)] bg-accent/5' : 'border-white/5 hover:border-white/20 bg-bg-elevated/30'

  return (
    <div 
      className={`border rounded-sm p-4 space-y-3 cursor-pointer transition-all duration-300 relative overflow-hidden ${borderGlow}`}
      onClick={onClick}
    >
      {isActive && <div className="absolute top-0 left-0 w-1 h-full bg-accent" />}
      
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {analysis.severity && (
            <span className={`text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-sm border ${severityColor}`}>
              {analysis.severity}
            </span>
          )}
          {analysis.eventType && (
            <span className="text-[8px] text-text-muted font-bold uppercase tracking-wider bg-white/5 px-1.5 py-0.5 rounded-sm">
              {analysis.eventType.replace('_', ' ')}
            </span>
          )}
        </div>
        <span className="text-[7px] font-mono text-text-disabled uppercase">
          {new Date(analysis.analyzedAt || Date.now()).toLocaleTimeString()}
        </span>
      </div>

      <div className="space-y-1">
        {analysis.location && analysis.location.name && (
           <div className="flex items-center gap-1 text-[8px] text-accent font-black uppercase tracking-widest">
             <span className="opacity-50">LOCATION:</span> {analysis.location.name}
           </div>
        )}
        <p className={`text-[12px] font-black leading-tight uppercase tracking-tight ${isActive ? 'text-white' : 'text-text-primary'}`}>
          {analysis.eventTitle}
        </p>
      </div>

      <p className="text-[10px] text-text-secondary leading-relaxed line-clamp-2 italic border-l border-white/10 pl-2">
        "{analysis.headline}"
      </p>

      {analysis.sectorImpacts && analysis.sectorImpacts.length > 0 && (
        <div className="pt-2 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[8px] font-black text-text-muted uppercase tracking-[0.2em]">Causal Vectors</p>
            <div className="h-[1px] flex-1 bg-white/5 mx-2" />
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {analysis.sectorImpacts.slice(0, 4).map((s: any, i: number) => {
              const isBullish = s.direction === 'bullish'
              const isBearish = s.direction === 'bearish'
              return (
                <div key={i} className="group/item flex flex-col bg-black/40 p-2 rounded-sm border border-white/5 hover:border-white/10 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] font-bold text-text-primary uppercase">{s.sector}</span>
                    <div className="flex items-center gap-2">
                      <span className={`text-[8px] font-black uppercase px-1 rounded-sm ${isBullish ? 'bg-bullish/10 text-bullish' : isBearish ? 'bg-bearish/10 text-bearish' : 'bg-white/5 text-text-muted'}`}>
                        {s.direction}
                      </span>
                      {s.confidence && (
                        <span className="text-[7px] font-mono text-text-disabled">{Math.round(s.confidence * 100)}% CONF</span>
                      )}
                    </div>
                  </div>
                  {s.topPick && (
                    <div className="flex items-center justify-between mt-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[7px] text-text-muted font-bold uppercase tracking-tighter">Top Exposure:</span>
                        <span className="text-[10px] font-mono font-black text-white bg-accent/20 px-1.5 rounded-sm ring-1 ring-accent/30 group-hover/item:bg-accent group-hover/item:text-white transition-all">
                          {s.topPick}
                        </span>
                      </div>
                      <span className="text-[7px] text-text-disabled font-medium italic truncate max-w-[100px]">{s.reasoning}</span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {analysis.keyRisks && analysis.keyRisks.length > 0 && (
        <div className="pt-1 flex flex-wrap gap-1">
          {analysis.keyRisks.slice(0, 2).map((risk: string, i: number) => (
            <span key={i} className="text-[7px] text-bearish/70 font-bold uppercase border border-bearish/20 px-1 rounded-sm">
              ⚠ {risk}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
