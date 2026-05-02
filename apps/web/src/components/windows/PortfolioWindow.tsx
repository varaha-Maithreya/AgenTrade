'use client'

import React, { useEffect, useState } from 'react'
import { AuthPrompt } from '@/components/auth/RequireAuth'
import { useAuth } from '@/components/auth/AuthProvider'
import { getPortfolio, getPortfolioImpact, type PortfolioHolding, type PortfolioImpact } from '@/lib/api'
import { PortfolioTable } from '@/components/portfolio/holdings-table'
import { ImpactGauge } from '@/components/portfolio/impact-gauge'

export function PortfolioWindow() {
  const { user, loading: authLoading } = useAuth()
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([])
  const [impact, setImpact] = useState<PortfolioImpact | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [h, i] = await Promise.all([getPortfolio(), getPortfolioImpact()])
      setHoldings(h)
      setImpact(i)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load portfolio')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      setHoldings([])
      setImpact(null)
      setError(null)
      setLoading(false)
      return
    }
    void load()
  }, [authLoading, user?.id])

  if (authLoading || loading) {
    return (
      <div className="h-full flex items-center justify-center bg-bg-base">
        <div className="text-[10px] text-text-muted uppercase tracking-widest animate-pulse">Loading Portfolio...</div>
      </div>
    )
  }
  if (!user) {
    return <AuthPrompt feature="portfolio" />
  }
  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 bg-bg-base">
        <p className="text-xs text-text-muted">{error}</p>
        <button onClick={load} className="px-3 py-1 text-[10px] bg-accent text-white rounded-sm">Retry</button>
      </div>
    )
  }

  const totalValue = holdings.reduce((s, h) => s + (h.currentPrice ?? h.avgCost ?? 0) * (h.quantity ?? 0), 0)
  const totalCost  = holdings.reduce((s, h) => s + (h.avgCost ?? 0) * (h.quantity ?? 0), 0)
  const totalPnl   = totalValue - totalCost
  const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0

  return (
    <div className="h-full flex flex-col bg-bg-base">
      {/* Header */}
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-8 border-b border-border">
        <span className="panel-label">Portfolio</span>
        <div className="flex items-center gap-2">
          <span className="text-[9px] text-text-muted">{holdings.length} position{holdings.length !== 1 ? 's' : ''}</span>
          <button onClick={load} className="text-[9px] text-accent hover:text-white transition-colors">↻ Refresh</button>
        </div>
      </div>

      {/* KPI strip */}
      {holdings.length > 0 && (
        <div className="flex-shrink-0 grid grid-cols-5 border-b border-border">
          {[
            { label: 'VALUE', value: `$${totalValue.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`, color: '' },
            { label: 'P&L', value: `${totalPnl >= 0 ? '+' : ''}$${Math.abs(totalPnl).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`, color: totalPnl >= 0 ? 'text-bullish' : 'text-bearish' },
            { label: 'RETURN', value: `${totalPnlPct >= 0 ? '+' : ''}${totalPnlPct.toFixed(2)}%`, color: totalPnlPct >= 0 ? 'text-bullish' : 'text-bearish' },
            { label: 'SENTIMENT', value: impact ? `${impact.netScore}/100` : '—', color: impact && impact.netScore >= 65 ? 'text-bullish' : impact && impact.netScore != null && impact.netScore < 45 ? 'text-bearish' : 'text-caution' },
            { label: 'POSITIONS', value: `${holdings.length}`, color: '' },
          ].map(({ label, value, color }) => (
            <div key={label} className="flex flex-col gap-0.5 px-2 py-1.5 border-r border-border last:border-r-0">
              <span className="text-[9px] font-semibold tracking-[0.06em] text-text-muted uppercase">{label}</span>
              <span className={`num text-xs font-semibold text-text-primary ${color}`}>{value}</span>
            </div>
          ))}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-hidden p-2">
        <div className="grid grid-cols-12 gap-2 h-full">
          <div className="col-span-3">
            <ImpactGauge impact={impact} holdingCount={holdings.length} />
          </div>
          <div className="col-span-9 overflow-auto custom-scrollbar">
            <PortfolioTable holdings={holdings} />
          </div>
        </div>
      </div>
    </div>
  )
}
