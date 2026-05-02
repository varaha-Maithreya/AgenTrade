'use client'

import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react'
import Map, { NavigationControl } from 'react-map-gl/maplibre'
import maplibregl from 'maplibre-gl'
import DeckGL from '@deck.gl/react'
import { ScreenGridLayer } from '@deck.gl/aggregation-layers'
import { IconLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers'
import type { MacroAnalysis } from '@/lib/api'
import 'maplibre-gl/dist/maplibre-gl.css'

interface Props {
  analyses: MacroAnalysis[] // This now contains both causal chains and raw geo-nodes
  onEventClick: (event: MacroAnalysis) => void
  onBoundsChange?: (bounds: { minLat: number, maxLat: number, minLon: number, maxLon: number }) => void
  activeEvent: MacroAnalysis | null
}

const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json'

// Institutional heatmap color scale (Cyan to Pink/Red)
const COLOR_RANGE: [number, number, number][] = [
  [1, 152, 189],
  [73, 227, 206],
  [216, 254, 181],
  [254, 237, 177],
  [254, 173, 84],
  [209, 55, 78]
]

export default function MacroMap({ analyses, onEventClick, onBoundsChange, activeEvent }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const deckRef = useRef<any>(null)
  const [dimensions, setDimensions] = useState({ width: 800, height: 400 })
  const [hoverInfo, setHoverInfo] = useState<any>(null)

  // Initial viewport for the globe
  const [viewState, setViewState] = useState({
    longitude: 0,
    latitude: 20,
    zoom: 1.5,
    pitch: 0, // Flattened from 45
    bearing: 0,
    transitionDuration: 1000
  })

  // Resize observer
  useEffect(() => {
    if (!containerRef.current) return
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setDimensions({ width, height })
    })
    obs.observe(containerRef.current)
    return () => obs.disconnect()
  }, [])

  // Update bounds for sidebar filtering
  useEffect(() => {
    if (onBoundsChange && mapRef.current) {
      const map = mapRef.current.getMap()
      const updateBounds = () => {
        const b = map.getBounds()
        onBoundsChange({
          minLat: b.getSouth(),
          maxLat: b.getNorth(),
          minLon: b.getWest(),
          maxLon: b.getEast()
        })
      }
      map.on('moveend', updateBounds)
      updateBounds() // Initial call
      return () => { map.off('moveend', updateBounds) }
    }
  }, [onBoundsChange])

  // Process macro events into geospatial data points
  const geoData = useMemo(() => {
    return analyses
      .filter((a): a is MacroAnalysis & { location: { lat: number; lon: number } } => (
        a.location != null && 
        typeof a.location.lat === 'number' && 
        typeof a.location.lon === 'number'
      ))
      .map(a => ({
        ...a,
        coordinates: [a.location.lon, a.location.lat], // Deck.gl expects [lng, lat]
        weight: a.severity === 'critical' ? 10 : a.severity === 'high' ? 6 : 2,
        color: a.severity === 'critical' ? [255, 40, 100] : a.severity === 'high' ? [255, 180, 0] : [0, 200, 255]
      }))
  }, [analyses])

  // Fly to active event
  useEffect(() => {
    if (activeEvent && activeEvent.location && typeof activeEvent.location.lat === 'number') {
      setViewState(prev => ({
        ...prev,
        longitude: activeEvent.location!.lon as number,
        latitude: activeEvent.location!.lat as number,
        zoom: 6, // zoom in closer
        pitch: 0,
        transitionDuration: 2000
      }))
    }
  }, [activeEvent])

  // Deck.gl Layers
  const layers = [
    // 1. ScreenGrid Heatmap for flattened density
    new ScreenGridLayer({
      id: 'grid-layer',
      data: geoData,
      pickable: false,
      opacity: 0.4,
      cellSizePixels: 40,
      colorRange: COLOR_RANGE,
      getPosition: (d: any) => d.coordinates,
      getWeight: (d: any) => d.weight,
    }),

    // 2. Scatterplot layer for individual events
    new ScatterplotLayer({
      id: 'scatter-layer',
      data: geoData,
      pickable: true,
      opacity: 0.9, 
      stroked: true,
      filled: true,
      radiusScale: 1, 
      radiusMinPixels: 3, 
      radiusMaxPixels: 15,
      lineWidthMinPixels: 1,
      getPosition: (d: any) => d.coordinates,
      getFillColor: (d: any) => [...d.color, 180] as [number,number,number,number],
      getLineColor: [255, 255, 255, 100],
      getRadius: (d: any) => d.weight * 5000,
      onClick: (info) => {
        if (info.object) onEventClick(info.object as MacroAnalysis)
      },
      onHover: (info) => {
        setHoverInfo(info)
        return false
      }
    }),

    // 3. Text labels for high-value analyses (Active Vectors)
    new TextLayer({
      id: 'text-layer',
      data: geoData.filter(d => d.causalSteps != null), 
      getPosition: (d: any) => d.coordinates,
      getText: (d: any) => d.headline || d.eventTitle || d.title,
      getSize: viewState.zoom < 4 ? 0 : 10, // Slightly smaller text
      getAngle: 0,
      getTextAnchor: 'start',
      getAlignmentBaseline: 'center',
      getColor: [255, 255, 255, 220],
      getPixelOffset: [12, 0],
      fontFamily: 'JetBrains Mono, monospace',
      fontWeight: 900,
      outlineWidth: 2,
      outlineColor: [0, 0, 0, 200],
      characterSet: 'auto'
    }),
    // 4. Highlight Ring for Active Event
    new ScatterplotLayer({
      id: 'active-highlight-layer',
      data: activeEvent && activeEvent.location && typeof activeEvent.location.lat === 'number' ? [activeEvent] : [],
      getPosition: (d: any) => [d.location.lon, d.location.lat],
      getFillColor: [79, 110, 247, 100],
      getLineColor: [79, 110, 247, 255],
      stroked: true,
      filled: false,
      lineWidthMinPixels: 2,
      radiusMinPixels: 20,
      radiusMaxPixels: 100,
      radiusScale: 1,
      getRadius: 10000,
      transitions: {
        getPosition: 600,
        getRadius: 600
      }
    })
  ]

  return (
    <div ref={containerRef} className="w-full h-full relative cursor-crosshair bg-[#090b14]">
      <DeckGL
        ref={deckRef}
        layers={layers}
        viewState={viewState}
        onViewStateChange={(e: any) => setViewState(e.viewState)}
        controller={true}
        getCursor={({ isDragging, isHovering }) => isDragging ? 'grabbing' : isHovering ? 'pointer' : 'crosshair'}
      >
        <Map
          ref={mapRef}
          mapStyle={MAP_STYLE}
          reuseMaps
          mapLib={maplibregl as any}
        />
      </DeckGL>

      {/* Custom HUD Tooltip */}
      {hoverInfo && hoverInfo.object && (
        <div 
          className="absolute z-50 pointer-events-none bg-black/80 backdrop-blur-md border border-white/20 p-3 rounded-sm shadow-[0_0_20px_rgba(0,0,0,0.8)]"
          style={{ 
            left: hoverInfo.x + 15, 
            top: hoverInfo.y + 15,
            transform: 'translate(0, -50%)'
          }}
        >
          {/* If hovering over a hex bin cluster */}
          {hoverInfo.object.points ? (
            <div className="flex flex-col min-w-[150px]">
              <span className="text-[9px] font-black uppercase tracking-widest text-text-muted border-b border-white/10 pb-1 mb-2">
                Regional Cluster
              </span>
              <span className="text-xl font-black text-accent tabular-nums leading-none">
                {hoverInfo.object.points.length} <span className="text-[10px] text-text-secondary font-normal uppercase tracking-widest">Events</span>
              </span>
              <span className="text-[8px] text-white/40 italic mt-1">Zoom in to decompose causality</span>
            </div>
          ) : (
            /* If hovering over a single scatterpoint event */
            <div className="flex flex-col max-w-[220px]">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-[8px] font-black uppercase tracking-widest px-1 py-0.5 rounded-sm" 
                      style={{ background: `rgba(${hoverInfo.object.color.join(',')}, 0.2)`, color: `rgb(${hoverInfo.object.color.join(',')})` }}>
                  {hoverInfo.object.severity}
                </span>
                <span className="text-[7px] text-white/50 font-mono uppercase">{hoverInfo.object.eventType || 'CATALYST'}</span>
              </div>
              <p className="text-[11px] font-bold text-white leading-snug">
                {hoverInfo.object.headline || hoverInfo.object.eventTitle || hoverInfo.object.title}
              </p>
              {hoverInfo.object.location?.name && (
                <p className="text-[8px] font-mono text-text-muted mt-2 border-t border-white/10 pt-1 truncate">
                  📍 {hoverInfo.object.location.name}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Geospatial Intel HUD Overlay */}
      <div className="absolute top-4 left-4 pointer-events-none flex flex-col gap-1 z-10">
        <h3 className="text-[12px] font-black uppercase tracking-[0.25em] text-white/90 drop-shadow-md">Geospatial Recon</h3>
        <div className="flex items-center gap-3 mt-1">
          <div className="flex items-center gap-1.5 bg-black/40 px-2 py-1 rounded-sm border border-white/10 backdrop-blur-sm">
            <div className="w-1.5 h-1.5 rounded-full bg-bullish animate-pulse shadow-[0_0_5px_rgba(34,197,94,0.5)]" />
            <span className="text-[8px] font-bold text-white/60 uppercase tracking-widest">Global Link: ACTIVE</span>
          </div>
          <div className="flex items-center gap-1.5 bg-black/40 px-2 py-1 rounded-sm border border-white/10 backdrop-blur-sm">
            <span className="text-[8px] font-black text-accent uppercase tracking-widest">{geoData.length} VECTORS</span>
          </div>
        </div>
      </div>

      {activeEvent && (
        <div className="absolute bottom-6 left-6 pointer-events-none bg-black/80 backdrop-blur-xl border border-accent/40 p-4 rounded-sm shadow-[0_0_30px_rgba(79,110,247,0.15)] z-10 w-64">
          <div className="flex items-center justify-between mb-2">
            <p className="text-[8px] font-black text-accent uppercase tracking-[0.2em] flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-accent rounded-full animate-ping inline-block" /> Coordinate Lock
            </p>
            <span className="text-[7px] text-white/30 font-mono">LAT:{activeEvent.location?.lat?.toFixed(2)} LNG:{activeEvent.location?.lon?.toFixed(2)}</span>
          </div>
          <p className="text-[12px] font-black text-white uppercase leading-tight border-l-2 border-accent pl-2">
            {activeEvent.location?.name || 'International Waters'}
          </p>
        </div>
      )}

      {/* Camera telemetry HUD */}
      <div className="absolute bottom-4 right-4 text-[8px] font-mono text-white/30 uppercase tracking-[0.3em] pointer-events-none bg-black/40 px-2 py-1 rounded-sm border border-white/5 z-10">
        ALT: {(100 / viewState.zoom).toFixed(2)}KM | PITCH: {viewState.pitch.toFixed(0)}°
      </div>
    </div>
  )
}
