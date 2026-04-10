import { getPortfolio, getPortfolioImpact, type PortfolioHolding, type PortfolioImpact } from '@/lib/api'
import { PortfolioTable } from '@/components/portfolio/holdings-table'
import { ImpactGauge } from '@/components/portfolio/impact-gauge'

export const dynamic = 'force-dynamic'

export default async function PortfolioPage() {
  let holdings: PortfolioHolding[], impact: PortfolioImpact | null

  try {
    ;[holdings, impact] = await Promise.all([
      getPortfolio(),
      getPortfolioImpact(),
    ])
  } catch {
    holdings = []
    impact = null
  }

  const totalValue = holdings.reduce((s, h) => {
    const price = h.currentPrice ?? h.avgCost ?? 0
    return s + price * (h.quantity ?? 0)
  }, 0)

  const totalCost = holdings.reduce((s, h) => s + (h.avgCost ?? 0) * (h.quantity ?? 0), 0)
  const totalPnl = totalValue - totalCost
  const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0

  return (
    <div className="flex flex-col h-full">
      {/* Page header */}
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-9 border-b border-border bg-bg-base">
        <span className="panel-label">Portfolio</span>
        <span className="text-[10px] text-text-muted">{holdings.length} position{holdings.length !== 1 ? 's' : ''}</span>
      </div>

      {/* KPI strip */}
      {holdings.length > 0 && (
        <div className="flex-shrink-0 grid grid-cols-5 border-b border-border">
          {[
            { label: 'TOTAL VALUE', value: `$${totalValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, color: '' },
            { label: 'TOTAL P&L',   value: `${totalPnl >= 0 ? '+' : ''}$${Math.abs(totalPnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, color: totalPnl >= 0 ? 'text-bullish' : 'text-bearish' },
            { label: 'RETURN',      value: `${totalPnlPct >= 0 ? '+' : ''}${totalPnlPct.toFixed(2)}%`, color: totalPnlPct >= 0 ? 'text-bullish' : 'text-bearish' },
            { label: 'SENTIMENT',   value: impact ? `${impact.netScore}/100` : '—', color: impact && impact.netScore >= 65 ? 'text-bullish' : impact && impact.netScore < 45 ? 'text-bearish' : 'text-caution' },
            { label: 'POSITIONS',   value: `${holdings.length}`, color: '' },
          ].map(({ label, value, color }) => (
            <div key={label} className="flex flex-col gap-0.5 px-3 py-2 border-r border-border last:border-r-0">
              <span className="text-[9px] font-semibold tracking-[0.08em] text-text-muted uppercase">{label}</span>
              <span className={`num text-sm font-semibold text-text-primary ${color}`}>{value}</span>
            </div>
          ))}
        </div>
      )}

      {/* Content area */}
      <div className="flex-1 overflow-hidden">
        {holdings.length === 0 ? (
          <div className="p-3 grid grid-cols-12 gap-2">
            <div className="col-span-4">
              <ImpactGauge impact={impact} holdingCount={holdings.length} />
            </div>
            <div className="col-span-8">
              <PortfolioTable holdings={holdings} />
            </div>
          </div>
        ) : (
          <div className="p-3 grid grid-cols-12 gap-2 h-full">
            <div className="col-span-3 flex flex-col gap-2">
              <ImpactGauge impact={impact} holdingCount={holdings.length} />
            </div>
            <div className="col-span-9 overflow-auto">
              <PortfolioTable holdings={holdings} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
