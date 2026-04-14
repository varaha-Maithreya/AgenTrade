'use client'

import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react'
import dynamic from 'next/dynamic'
import type { MacroAnalysis } from '@/lib/api'
import * as THREE from 'three'

const Globe = dynamic(() => import('react-globe.gl'), { ssr: false })

interface Props {
  analyses: MacroAnalysis[]
  onEventClick: (event: MacroAnalysis) => void
  activeEvent: MacroAnalysis | null
}

export default function MacroGlobe({ analyses, onEventClick, activeEvent }: Props) {
  const globeRef = useRef<any>(null)
  const [dimensions, setDimensions] = useState({ width: 800, height: 400 })
  const containerRef = useRef<HTMLDivElement>(null)
  const [hoveredEvent, setHoveredEvent] = useState<MacroAnalysis | null>(null)
  const [altitude, setAltitude] = useState(2.5)

  useEffect(() => {
    if (!containerRef.current) return
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setDimensions({ width, height })
    })
    obs.observe(containerRef.current)
    return () => obs.disconnect()
  }, [])

  // Filter and prepare data
  const geoData = useMemo(() => {
    return analyses
      .filter((a): a is MacroAnalysis & { location: { lat: number; lon: number } } => (
        a.location != null && a.location.lat != null && a.location.lon != null
      ))
      .map(a => ({
        ...a,
        lat: a.location.lat,
        lng: a.location.lon,
        weight: a.severity === 'critical' ? 1.0 : a.severity === 'high' ? 0.7 : 0.4,
        color: a.severity === 'critical' ? '#ef4444' : a.severity === 'high' ? '#f59e0b' : '#3b82f6',
      }))
  }, [analyses])

  // Heatmap / Hex-bin calculation
  const hexData = useMemo(() => geoData, [geoData])

  useEffect(() => {
    if (globeRef.current) {
      const globe = globeRef.current
      globe.controls().autoRotate = true
      globe.controls().autoRotateSpeed = 0.3
      globe.controls().enableDamping = true
      globe.controls().dampingFactor = 0.1
      globe.pointOfView({ altitude: 2.5 })
      
      // Scene enhancements
      const scene = globe.scene()
      scene.add(new THREE.AmbientLight(0xffffff, 0.4))
      const dLight = new THREE.DirectionalLight(0xffffff, 1.2)
      dLight.position.set(1, 1, 1)
      scene.add(dLight)

      // Listen to zoom
      globe.controls().addEventListener('change', () => {
        const alt = globe.pointOfView().altitude
        setAltitude(alt)
      })
    }
  }, [])

  useEffect(() => {
    if (activeEvent && activeEvent.location && globeRef.current) {
      globeRef.current.pointOfView({
        lat: activeEvent.location.lat,
        lng: activeEvent.location.lon,
        altitude: 1.0
      }, 1200)
      globeRef.current.controls().autoRotate = false
    }
  }, [activeEvent])

  const onHover = useCallback((obj: any) => {
    setHoveredEvent(obj as MacroAnalysis || null)
  }, [])

  // LOD: Only show labels and detailed markers when zoomed in
  const showLabels = altitude < 1.8
  const showHex = altitude >= 0.8

  return (
    <div ref={containerRef} className="w-full h-full relative cursor-move bg-[#000510]">
      <Globe
        ref={globeRef}
        width={dimensions.width}
        height={dimensions.height}
        // High-res textures
        globeImageUrl="//unpkg.com/three-globe/example/img/earth-blue-marble.jpg"
        bumpImageUrl="//unpkg.com/three-globe/example/img/earth-topology.png"
        backgroundImageUrl="//unpkg.com/three-globe/example/img/night-sky.png"
        backgroundColor="rgba(0,0,0,0)"
        
        // Atmosphere
        showAtmosphere={true}
        atmosphereColor="#3a228a"
        atmosphereAltitude={0.15}

        // Heatmap layer (Snapchat style density)
        hexBinPointsData={showHex ? hexData : []}
        hexBinPointWeight="weight"
        hexAltitude={d => (d as any).sumWeight * 0.08}
        hexBinResolution={altitude > 2 ? 3 : altitude > 1 ? 4 : 5}
        hexTopColor={d => (d as any).points[0].color}
        hexSideColor={d => (d as any).points[0].color}
        hexBinMerge={true}
        hexLabel={d => `
          <div class="bg-black/90 backdrop-blur-md p-3 border border-white/10 rounded-sm text-[10px] font-mono uppercase shadow-2xl">
            <b class="text-accent">${(d as any).points.length} Macro Vectors</b> in this cluster
            <div class="mt-1 h-[1px] bg-white/10 w-full"></div>
            <p class="mt-1 text-white/40 italic">Zoom in to decompose causality</p>
          </div>
        `}

        // Labels (Only when zoomed in)
        labelsData={showLabels ? geoData : []}
        labelLat={d => (d as any).lat}
        labelLng={d => (d as any).lng}
        labelText={d => (d as any).headline || (d as any).eventTitle || (d as any).title}
        labelSize={d => (d as any).weight * 1.5}
        labelDotRadius={0.5}
        labelColor={d => (d as any).color}
        labelResolution={3}
        onLabelClick={d => onEventClick(d as MacroAnalysis)}
        onLabelHover={onHover}

        // Animated Rings (Beacon effect)
        ringsData={geoData}
        ringLat={d => (d as any).lat}
        ringLng={d => (d as any).lng}
        ringColor={d => (d as any).color}
        ringMaxRadius={d => (d as any).weight * 10}
        ringPropagationSpeed={3}
        ringRepeatPeriod={1000}

        // HTML Popups (Institutional HUD)
        htmlElementsData={geoData}
        htmlLat={d => (d as any).lat}
        htmlLng={d => (d as any).lng}
        htmlElement={(d: any) => {
          const el = document.createElement('div')
          const isActive = activeEvent?.id === d.id
          const isHovered = hoveredEvent?.id === d.id
          
          if (isActive || isHovered || (showLabels && d.severity === 'critical')) {
            el.innerHTML = `
              <div class="flex flex-col items-center group pointer-events-none">
                <div class="bg-black/80 backdrop-blur-md border border-white/20 p-2 rounded-sm mb-2 shadow-2xl transition-all scale-100 origin-bottom">
                  <div class="flex items-center gap-2 mb-1">
                    <span class="text-[8px] font-black uppercase tracking-widest px-1 py-0.5 rounded-sm" style="background: ${d.color}22; color: ${d.color}; border: 1px solid ${d.color}44">${d.severity}</span>
                    <span class="text-[7px] text-white/40 font-mono">${d.eventType || 'CATALYST'}</span>
                  </div>
                  <p class="text-[10px] font-bold text-white max-w-[180px] leading-tight">${d.headline || d.eventTitle || d.title}</p>
                </div>
                <div class="w-2.5 h-2.5 rounded-full animate-ping shadow-[0_0_10px_current]" style="background: ${d.color}"></div>
              </div>
            `
          } else {
            // Invisible but interactive point
            el.innerHTML = '<div class="w-2 h-2 rounded-full opacity-20 bg-white/20 hover:opacity-100 transition-opacity"></div>'
          }
          return el
        }}
      />
      
      <div className="absolute top-3 left-3 pointer-events-none flex flex-col gap-1">
        <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white/80">Geospatial Intel Engine</h3>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-bearish animate-pulse shadow-[0_0_5px_rgba(239,68,68,0.5)]" />
            <span className="text-[8px] font-bold text-white/40 uppercase tracking-widest">Global Scan Active</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[8px] font-bold text-accent uppercase tracking-widest">{geoData.length} Heat Zones Found</span>
          </div>
        </div>
      </div>

      {activeEvent && (
        <div className="absolute bottom-3 left-3 pointer-events-none bg-black/60 backdrop-blur-lg border border-white/10 p-3 rounded-sm animate-in fade-in slide-in-from-bottom-2">
          <p className="text-[8px] font-black text-accent uppercase tracking-[0.2em] mb-1">Coordinate Lock</p>
          <p className="text-[12px] font-bold text-white uppercase max-w-[200px] leading-tight">
            {activeEvent.location?.name || 'International Waters'}
          </p>
          <div className="mt-2 flex gap-2">
             <div className="h-1 flex-1 bg-white/10 rounded-full overflow-hidden">
                <div className="h-full bg-accent animate-progress" style={{ width: '100%' }} />
             </div>
          </div>
        </div>
      )}

      {/* Altitude HUD */}
      <div className="absolute bottom-3 right-3 text-[8px] font-mono text-white/20 uppercase tracking-[0.3em] pointer-events-none">
        ALT: {altitude.toFixed(2)}KM | RES: HIGH
      </div>
    </div>
  )
}
