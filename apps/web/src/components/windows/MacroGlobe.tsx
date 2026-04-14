'use client'

import React, { useRef, useEffect, useState, useMemo } from 'react'
import dynamic from 'next/dynamic'
import type { MacroAnalysis } from '@/lib/api'

const Globe = dynamic(() => import('react-globe.gl'), { ssr: false })

interface Props {
  analyses: MacroAnalysis[]
  onEventClick: (event: MacroAnalysis) => void
  activeEvent: MacroAnalysis | null
}

export default function MacroGlobe({ analyses, onEventClick, activeEvent }: Props) {
  const globeRef = useRef<any>()
  const [dimensions, setDimensions] = useState({ width: 800, height: 400 })
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!containerRef.current) return
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setDimensions({ width, height })
    })
    obs.observe(containerRef.current)
    return () => obs.disconnect()
  }, [])

  const globeData = useMemo(() => {
    return analyses
      .filter(a => a.location && a.location.lat != null && a.location.lon != null)
      .map(a => ({
        ...a,
        lat: a.location.lat,
        lng: a.location.lon,
        size: a.severity === 'critical' ? 1.5 : a.severity === 'high' ? 1.0 : 0.5,
        color: a.severity === 'critical' ? '#ef4444' : a.severity === 'high' ? '#f59e0b' : '#3b82f6',
      }))
  }, [analyses])

  useEffect(() => {
    if (globeRef.current) {
      globeRef.current.controls().autoRotate = true
      globeRef.current.controls().autoRotateSpeed = 0.5
      globeRef.current.pointOfView({ altitude: 2.0 })
    }
  }, [globeData])

  useEffect(() => {
    if (activeEvent && activeEvent.location && globeRef.current) {
      globeRef.current.pointOfView({
        lat: activeEvent.location.lat,
        lng: activeEvent.location.lon,
        altitude: 1.0
      }, 1000)
    }
  }, [activeEvent])

  return (
    <div ref={containerRef} className="w-full h-full relative cursor-move">
      <Globe
        ref={globeRef}
        width={dimensions.width}
        height={dimensions.height}
        globeImageUrl="//unpkg.com/three-globe/example/img/earth-night.jpg"
        bumpImageUrl="//unpkg.com/three-globe/example/img/earth-topology.png"
        backgroundColor="rgba(0,0,0,0)"
        labelsData={globeData}
        labelLat={d => (d as any).lat}
        labelLng={d => (d as any).lng}
        labelText={d => (d as any).headline || (d as any).eventTitle}
        labelSize={d => (d as any).size}
        labelDotRadius={d => (d as any).size / 2}
        labelColor={d => (d as any).color}
        labelResolution={2}
        onLabelClick={(d) => onEventClick(d as MacroAnalysis)}
        ringsData={globeData}
        ringLat={d => (d as any).lat}
        ringLng={d => (d as any).lng}
        ringColor={d => (d as any).color}
        ringMaxRadius={d => (d as any).size * 5}
        ringPropagationSpeed={3}
        ringRepeatPeriod={1000}
      />
      <div className="absolute top-2 left-2 pointer-events-none">
        <h3 className="text-[10px] font-black uppercase tracking-widest text-text-muted">Global Event Radar</h3>
      </div>
    </div>
  )
}
