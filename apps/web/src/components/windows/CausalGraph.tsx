'use client'

import React, { useRef, useEffect, useState, useMemo } from 'react'
import dynamic from 'next/dynamic'
import { getMacroGraphData } from '@/lib/api'

const ForceGraph2D = dynamic(() => import('react-force-graph-2d'), { ssr: false })

interface Props {
  eventTitle: string | null
}

export default function CausalGraph({ eventTitle }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const graphRef = useRef<any>()
  const [dimensions, setDimensions] = useState({ width: 400, height: 300 })
  const [graphData, setGraphData] = useState<{ nodes: any[], links: any[] }>({ nodes: [], links: [] })

  useEffect(() => {
    if (!containerRef.current) return
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setDimensions({ width, height })
    })
    obs.observe(containerRef.current)
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    if (!eventTitle) {
      setGraphData({ nodes: [], links: [] })
      return
    }

    getMacroGraphData(eventTitle).then(data => {
      setGraphData(data)
    }).catch(console.error)
  }, [eventTitle])

  const nodeColor = (node: any) => {
    if (node.label === 'Article') return '#ef4444' // Red
    if (node.label === 'Sector') return '#f59e0b' // Amber
    if (node.label === 'Company') return '#3b82f6' // Blue
    if (node.label === 'Location') return '#10b981' // Green
    return '#9ca3af'
  }

  return (
    <div ref={containerRef} className="w-full h-full relative bg-bg-card/50 border border-border rounded-sm overflow-hidden">
      {!eventTitle ? (
        <div className="flex items-center justify-center h-full text-[10px] text-text-muted uppercase tracking-widest">
          Select an event to view Causal Graph
        </div>
      ) : graphData.nodes.length === 0 ? (
        <div className="flex items-center justify-center h-full text-[10px] text-text-muted uppercase tracking-widest animate-pulse">
          Querying Graph Database...
        </div>
      ) : (
        <ForceGraph2D
          ref={graphRef}
          width={dimensions.width}
          height={dimensions.height}
          graphData={graphData}
          nodeLabel={(node: any) => node.title || node.name || node.ticker || node.id}
          nodeColor={nodeColor}
          nodeRelSize={6}
          linkColor={() => 'rgba(255,255,255,0.2)'}
          linkWidth={1.5}
          linkDirectionalArrowLength={3.5}
          linkDirectionalArrowRelPos={1}
          onEngineStop={() => {
            if (graphRef.current) {
              graphRef.current.zoomToFit(400, 20)
            }
          }}
        />
      )}
      <div className="absolute bottom-2 right-2 flex gap-2 text-[8px] uppercase tracking-widest">
        <span className="text-bearish">● Event</span>
        <span className="text-bullish">● Company</span>
        <span className="text-caution">● Sector</span>
        <span className="text-[#10b981]">● Location</span>
      </div>
    </div>
  )
}
