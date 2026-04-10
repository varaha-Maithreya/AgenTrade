'use client'

import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from 'react'
import { TickerDrawer } from './TickerDrawer'

interface TickerDrawerContextValue {
  openTicker: (ticker: string) => void
  closeTicker: () => void
  activeTicker: string | null
}

const TickerDrawerContext = createContext<TickerDrawerContextValue | null>(null)

export function TickerDrawerProvider({ children }: { children: ReactNode }) {
  const [activeTicker, setActiveTicker] = useState<string | null>(null)

  const openTicker = useCallback((ticker: string) => {
    setActiveTicker(ticker.toUpperCase())
  }, [])

  const closeTicker = useCallback(() => {
    setActiveTicker(null)
  }, [])

  return (
    <TickerDrawerContext.Provider value={{ openTicker, closeTicker, activeTicker }}>
      {children}
      <TickerDrawer ticker={activeTicker} onClose={closeTicker} />
    </TickerDrawerContext.Provider>
  )
}

export function useTickerDrawer() {
  const ctx = useContext(TickerDrawerContext)
  if (!ctx) throw new Error('useTickerDrawer must be used inside TickerDrawerProvider')
  return ctx
}
