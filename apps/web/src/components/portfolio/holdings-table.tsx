'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Microscope } from 'lucide-react'
import type { PortfolioHolding } from '@/lib/api'
import { formatPrice, changeColor } from '@/lib/utils'
import { AddTickerModal } from './AddTickerModal'
import { DeepResearchModal } from './DeepResearchModal'

interface Props {
  holdings: PortfolioHolding[]
}

export function PortfolioTable({ holdings }: Props) {
  const router = useRouter()
  const [showAddModal, setShowAddModal] = useState(false)
  const [researchTicker, setResearchTicker] = useState<{ ticker: string; name: string } | null>(null)

  return (
    <>
      <div className="bg-bg-card border border-border rounded-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-bg-secondary">
          <span className="text-xs font-semibold text-text-primary">Holdings</span>
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1 text-[10px] font-medium text-accent hover:text-accent/80 bg-accent/10 hover:bg-accent/15 border border-accent/20 rounded-md px-2 py-1 transition-colors"
          >
            <Plus size={11} />
            Add
          </button>
        </div>

        {!holdings.length ? (
          <div className="p-6 text-center">
            <p className="text-xs text-text-muted">No holdings yet.</p>
            <button
              onClick={() => setShowAddModal(true)}
              className="mt-2 text-xs text-accent hover:underline"
            >
              + Add your first holding
            </button>
          </div>
        ) : (
          <>
            {/* Column headers */}
            <div className="grid grid-cols-12 gap-2 px-4 py-2.5 text-[10px] font-medium text-text-muted border-b border-border">
              <div className="col-span-2">TICKER</div>
              <div className="col-span-3">NAME</div>
              <div className="col-span-1 text-right">WEIGHT</div>
              <div className="col-span-1 text-right">QTY</div>
              <div className="col-span-2 text-right">AVG COST</div>
              <div className="col-span-1 text-right">PRICE</div>
              <div className="col-span-1 text-right">P&amp;L</div>
              <div className="col-span-1" />
            </div>

            {/* Rows */}
            <div className="divide-y divide-border-subtle">
              {holdings.map(h => (
                <div
                  key={h.ticker}
                  onClick={() => router.push(`/analysis/${h.ticker}`)}
                  className="grid grid-cols-12 gap-2 px-4 py-2 text-xs hover:bg-bg-hover transition-colors items-center cursor-pointer"
                >
                  <div className="col-span-2 font-bold text-accent">{h.ticker}</div>
                  <div className="col-span-3 text-text-secondary truncate">{h.company.name}</div>
                  <div className="col-span-1 text-right tabular-nums">{(h.weight * 100).toFixed(0)}%</div>
                  <div className="col-span-1 text-right tabular-nums">{h.quantity}</div>
                  <div className="col-span-2 text-right tabular-nums">{formatPrice(h.avgCost)}</div>
                  <div className="col-span-1 text-right tabular-nums">
                    {h.currentPrice ? formatPrice(h.currentPrice) : '—'}
                  </div>
                  <div className={`col-span-1 text-right tabular-nums font-medium ${changeColor(h.pnl || 0)}`}>
                    {h.pnl != null ? formatPrice(h.pnl) : '—'}
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <button
                      onClick={e => {
                        e.stopPropagation()
                        setResearchTicker({ ticker: h.ticker, name: h.company.name })
                      }}
                      title="Deep Research"
                      className="text-text-muted hover:text-accent transition-colors p-1 rounded hover:bg-accent/10"
                    >
                      <Microscope size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {showAddModal && <AddTickerModal onClose={() => setShowAddModal(false)} />}

      {researchTicker && (
        <DeepResearchModal
          ticker={researchTicker.ticker}
          name={researchTicker.name}
          onClose={() => setResearchTicker(null)}
        />
      )}
    </>
  )
}
