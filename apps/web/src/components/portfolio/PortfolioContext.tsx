'use client'

import React, { createContext, useContext, useState, useEffect } from 'react'
import { getPortfolio, addPortfolioHolding, removePortfolioHolding, type PortfolioHolding } from '@/lib/api'

interface PortfolioContextType {
  holdings: PortfolioHolding[]
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  addTicker: (ticker: string, weight: number) => Promise<void>
  removeTicker: (ticker: string) => Promise<void>
}

const PortfolioContext = createContext<PortfolioContextType | undefined>(undefined)

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = async () => {
    setLoading(true)
    try {
      const data = await getPortfolio()
      setHoldings(data)
      setError(null)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const addTicker = async (ticker: string, weight: number) => {
    await addPortfolioHolding({ ticker, weight })
    await refresh()
  }

  const removeTicker = async (ticker: string) => {
    await removePortfolioHolding(ticker)
    await refresh()
  }

  useEffect(() => {
    refresh()
  }, [])

  return (
    <PortfolioContext.Provider value={{ holdings, loading, error, refresh, addTicker, removeTicker }}>
      {children}
    </PortfolioContext.Provider>
  )
}

export function usePortfolio() {
  const context = useContext(PortfolioContext)
  if (context === undefined) {
    throw new Error('usePortfolio must be used within a PortfolioProvider')
  }
  return context
}
