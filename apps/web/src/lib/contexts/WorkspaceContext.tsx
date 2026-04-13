'use client'

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'

export interface WidgetState {
  id: string
  type: string
  title: string
  params?: Record<string, string>
  x: number
  y: number
  width: number
  height: number
  zIndex: number
  isMinimized: boolean
  isMaximized: boolean
}

export interface OpenWindowEvent {
  type: string
  title: string
  params?: Record<string, string>
}

interface WorkspaceContextType {
  widgets: WidgetState[]
  activeWidgetId: string | null
  updateWidget: (id: string, updates: Partial<WidgetState>) => void
  bringToFront: (id: string) => void
  closeWidget: (id: string) => void
  addWidget: (type: string, title: string, params?: Record<string, string>) => void
  openWindow: (type: string, title: string, params?: Record<string, string>) => void
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined)

// Global helper — callable outside React tree (from Links, nav, anywhere)
export function dispatchOpenWindow(type: string, title: string, params?: Record<string, string>) {
  window.dispatchEvent(new CustomEvent('openWindow', { detail: { type, title, params } }))
}

const DEFAULT_WIDGETS: WidgetState[] = [
  { id: 'market-chart',    type: 'MARKET_CHART',    title: 'Market Chart',      x: 16, y: 16, width: 820, height: 300, zIndex: 1, isMinimized: false, isMaximized: false },
  { id: 'sector-heatmap', type: 'SECTOR_HEATMAP',   title: 'Sector Heat',       x: 16, y: 332, width: 520, height: 400, zIndex: 2, isMinimized: false, isMaximized: false },
  { id: 'signal-feed',    type: 'SIGNAL_FEED',      title: 'Signal Feed',       x: 552, y: 332, width: 380, height: 400, zIndex: 3, isMinimized: false, isMaximized: false },
  { id: 'market-overview',type: 'MARKET_OVERVIEW',  title: 'Market Overview',   x: 852, y: 16, width: 390, height: 300, zIndex: 4, isMinimized: false, isMaximized: false },
]

const WINDOW_SIZES: Record<string, { width: number; height: number }> = {
  ANALYSIS:   { width: 960, height: 600 },
  QUANT:      { width: 900, height: 580 },
  PORTFOLIO:  { width: 800, height: 520 },
  WATCHLIST:  { width: 720, height: 500 },
  SCREENER:   { width: 860, height: 540 },
  NEWS:       { width: 680, height: 500 },
  SIGNALS:    { width: 700, height: 500 },
  MACRO:      { width: 760, height: 520 },
  SECTOR:     { width: 850, height: 550 },
  CHAT:       { width: 600, height: 560 },
  WEBULL:     { width: 860, height: 580 },
  RISK:       { width: 800, height: 500 },
  MARKET_CHART:    { width: 820, height: 300 },
  SECTOR_HEATMAP:  { width: 520, height: 400 },
  SIGNAL_FEED:     { width: 380, height: 400 },
  MARKET_OVERVIEW: { width: 390, height: 300 },
  MACRO_ALERTS:    { width: 400, height: 320 },
  TOP_MOVERS:      { width: 400, height: 320 },
  // Quant Lab inner module windows (compact panels)
  'risk-metrics':   { width: 320, height: 280 },
  'garch':          { width: 300, height: 230 },
  'kalman':         { width: 300, height: 220 },
  'timesfm':        { width: 320, height: 280 },
  'monte-carlo':    { width: 300, height: 210 },
  'backtest':       { width: 320, height: 280 },
  'mvo':            { width: 300, height: 250 },
  'factor-exposure':{ width: 300, height: 250 },
  'regression':     { width: 300, height: 210 },
  'correlation':    { width: 340, height: 290 },
  'regime':         { width: 300, height: 200 },
  'options-bs':     { width: 300, height: 260 },
  'risk-parity':    { width: 300, height: 210 },
  'kelly':          { width: 300, height: 210 },
}

export function WorkspaceProvider({ children, storageKey = 'agentrade_workspace_v2', defaultWidgets = DEFAULT_WIDGETS }: { children: React.ReactNode; storageKey?: string; defaultWidgets?: WidgetState[] }) {
  const [widgets, setWidgets] = useState<WidgetState[]>(defaultWidgets)
  const [activeWidgetId, setActiveWidgetId] = useState<string | null>(null)
  const [maxZIndex, setMaxZIndex] = useState(10)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const saved = localStorage.getItem(storageKey)
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map((w: WidgetState) => ({
            ...w,
            x: Number(w.x) || 0,
            y: Number(w.y) || 0,
            width: Number(w.width) || 700,
            height: Number(w.height) || 460,
            zIndex: Number(w.zIndex) || 1,
          }))
          setWidgets(normalized)
          const highestZ = Math.max(...normalized.map((w: WidgetState) => w.zIndex), 10)
          setMaxZIndex(highestZ + 1)
        }
      } catch { /* ignore */ }
    }
    setLoaded(true)
  }, [storageKey])

  useEffect(() => {
    if (!loaded) return
    localStorage.setItem(storageKey, JSON.stringify(widgets))
  }, [widgets, storageKey, loaded])

  const updateWidget = useCallback((id: string, updates: Partial<WidgetState>) => {
    setWidgets(prev => prev.map(w => w.id === id ? { ...w, ...updates } : w))
  }, [])

  const bringToFront = useCallback((id: string) => {
    setActiveWidgetId(id)
    setMaxZIndex(z => {
      const newZ = z + 1
      setWidgets(prev => prev.map(w => w.id === id ? { ...w, zIndex: newZ } : w))
      return newZ
    })
  }, [])

  const closeWidget = useCallback((id: string) => {
    setWidgets(prev => prev.filter(w => w.id !== id))
  }, [])

  const addWidget = useCallback((type: string, title: string, params?: Record<string, string>) => {
    const id = `${type.toLowerCase().replace(/_/g, '-')}-${Date.now()}`
    setMaxZIndex(z => {
      const newZ = z + 1
      const size = WINDOW_SIZES[type] ?? { width: 700, height: 460 }
      setWidgets(prev => {
        const offset = (prev.length % 6) * 28
        const newWidget: WidgetState = {
          id, type, title, params,
          x: 60 + offset, y: 60 + offset,
          width: size.width, height: size.height,
          zIndex: newZ, isMinimized: false, isMaximized: false,
        }
        return [...prev, newWidget]
      })
      setActiveWidgetId(id)
      return newZ
    })
  }, [])

  const openWindow = useCallback((type: string, title: string, params?: Record<string, string>) => {
    setWidgets(prev => {
      const key = JSON.stringify(params)
      const existing = prev.find(w => w.type === type && JSON.stringify(w.params) === key)
      if (existing) {
        // Already open — bring it to front and un-minimize
        setActiveWidgetId(existing.id)
        setMaxZIndex(z => {
          const newZ = z + 1
          setWidgets(p => p.map(w => w.id === existing.id ? { ...w, zIndex: newZ, isMinimized: false } : w))
          return newZ
        })
        return prev // no new widget
      }
      // Not open — add it
      setMaxZIndex(z => {
        const newZ = z + 1
        const size = WINDOW_SIZES[type] ?? { width: 700, height: 460 }
        const offset = (prev.length % 6) * 28
        const id = `${type.toLowerCase().replace(/_/g, '-')}-${Date.now()}`
        const newWidget: WidgetState = {
          id, type, title, params,
          x: 60 + offset, y: 60 + offset,
          width: size.width, height: size.height,
          zIndex: newZ, isMinimized: false, isMaximized: false,
        }
        setWidgets(p => [...p, newWidget])
        setActiveWidgetId(id)
        return newZ
      })
      return prev
    })
  }, [])

  // Global event bus: any component can call dispatchOpenWindow()
  useEffect(() => {
    const handler = (e: Event) => {
      const { type, title, params } = (e as CustomEvent<OpenWindowEvent>).detail
      openWindow(type, title, params)
    }
    window.addEventListener('openWindow', handler)
    return () => window.removeEventListener('openWindow', handler)
  }, [openWindow])

  return (
    <WorkspaceContext.Provider value={{ widgets, activeWidgetId, updateWidget, bringToFront, closeWidget, addWidget, openWindow }}>
      {children}
    </WorkspaceContext.Provider>
  )
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider')
  return ctx
}
