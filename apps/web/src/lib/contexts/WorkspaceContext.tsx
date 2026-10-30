'use client'

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'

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

const topZ = (widgets: WidgetState[]) => widgets.reduce((m, w) => Math.max(m, w.zIndex), 0)
const newWidgetId = (type: string) => `${type.toLowerCase().replace(/_/g, '-')}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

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
  BACKTEST:   { width: 1000, height: 640 },
  BUCKETS:    { width: 1000, height: 620 },
  PAPER:      { width: 720, height: 580 },
  SIGNAL_LAB: { width: 900, height: 640 },
  CHAT:       { width: 600, height: 560 },
  RISK:       { width: 800, height: 500 },
  MARKET_CHART:    { width: 820, height: 300 },
  SECTOR_HEATMAP:  { width: 520, height: 400 },
  SIGNAL_FEED:     { width: 380, height: 400 },
  MARKET_OVERVIEW: { width: 390, height: 300 },
  MACRO_ALERTS:    { width: 400, height: 320 },
  TOP_MOVERS:      { width: 400, height: 320 },
  // Quant Lab inner module windows (compact panels)
  'market-canvas':  { width: 980, height: 620 },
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

export function WorkspaceProvider({ children, defaultWidgets = DEFAULT_WIDGETS, storageKey }: { children: React.ReactNode; storageKey?: string; defaultWidgets?: WidgetState[] }) {
  const [widgets, setWidgets] = useState<WidgetState[]>(defaultWidgets)
  const [activeWidgetId, setActiveWidgetId] = useState<string | null>(null)
  const [maxZIndex, setMaxZIndex] = useState(10)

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

  // State updaters must be pure: React runs them twice in development, and the
  // old versions called setWidgets inside setMaxZIndex, which opened every
  // window twice with the same id.
  const makeWidget = (prev: WidgetState[], id: string, type: string, title: string, params?: Record<string, string>): WidgetState => {
    const size = WINDOW_SIZES[type] ?? { width: 700, height: 460 }
    const offset = (prev.length % 6) * 28
    return {
      id, type, title, params,
      x: 60 + offset, y: 60 + offset,
      width: size.width, height: size.height,
      zIndex: topZ(prev) + 1, isMinimized: false, isMaximized: false,
    }
  }

  const widgetsRef = useRef(widgets)
  widgetsRef.current = widgets

  const addWidget = useCallback((type: string, title: string, params?: Record<string, string>) => {
    const id = newWidgetId(type)
    setWidgets(prev => (prev.some(w => w.id === id) ? prev : [...prev, makeWidget(prev, id, type, title, params)]))
    setMaxZIndex(z => z + 1)
    setActiveWidgetId(id)
  }, [])

  const openWindow = useCallback((type: string, title: string, params?: Record<string, string>) => {
    const key = JSON.stringify(params)
    const id = newWidgetId(type)
    const match = (w: WidgetState) => w.type === type && JSON.stringify(w.params) === key
    const focusId = widgetsRef.current.find(match)?.id ?? id
    setWidgets(prev => {
      const existing = prev.find(match)
      if (existing) {
        // Already open: bring it to front and un-minimize
        const z = topZ(prev) + 1
        return prev.map(w => (w.id === existing.id ? { ...w, zIndex: z, isMinimized: false } : w))
      }
      if (prev.some(w => w.id === id)) return prev
      return [...prev, makeWidget(prev, id, type, title, params)]
    })
    setMaxZIndex(z => z + 1)
    setActiveWidgetId(focusId)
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
