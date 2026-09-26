'use client'

interface ConcentrationBarsProps {
  holdings: { ticker: string; weight: number }[]
}

export function ConcentrationBars({ holdings }: ConcentrationBarsProps) {
  const sortedHoldings = [...holdings].sort((a, b) => b.weight - a.weight).slice(0, 10)
  
  const getColor = (weight: number) => {
    if (weight > 20) return 'bg-bearish'
    if (weight > 10) return 'bg-caution'
    return 'bg-bullish'
  }

  const getLabel = (weight: number) => {
    if (weight > 20) return 'HIGH'
    if (weight > 10) return 'MEDIUM'
    return 'LOW'
  }

  if (!holdings.length) {
    return (
      <div className="py-4 text-center">
        <p className="text-xs text-text-muted">Add holdings to see concentration analysis</p>
      </div>
    )
  }

  const top1Weight = sortedHoldings[0]?.weight ?? 0
  const top3Weight = sortedHoldings.slice(0, 3).reduce((sum, h) => sum + h.weight, 0)
  const top5Weight = sortedHoldings.slice(0, 5).reduce((sum, h) => sum + h.weight, 0)

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
        Concentration Risk
      </h3>

      {/* Summary Stats */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="text-center p-2 bg-bg-primary rounded">
          <div className="text-lg font-bold text-text-primary">{sortedHoldings[0]?.ticker || '-'}</div>
          <div className="text-[10px] text-text-muted">Top Holding</div>
        </div>
        <div className="text-center p-2 bg-bg-primary rounded">
          <div className="text-lg font-bold text-text-primary">{top3Weight.toFixed(1)}%</div>
          <div className="text-[10px] text-text-muted">Top 3</div>
        </div>
        <div className="text-center p-2 bg-bg-primary rounded">
          <div className="text-lg font-bold text-text-primary">{top5Weight.toFixed(1)}%</div>
          <div className="text-[10px] text-text-muted">Top 5</div>
        </div>
      </div>

      {/* Bars */}
      <div className="space-y-2">
        {sortedHoldings.map((holding, i) => (
          <div key={holding.ticker} className="flex items-center gap-2">
            <span className="text-xs text-text-muted w-12 shrink-0 truncate" title={holding.ticker}>{holding.ticker}</span>
            <div className="flex-1 h-4 bg-bg-primary rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${getColor(holding.weight)}`}
                style={{ width: `${Math.max(0, Math.min(holding.weight, 100))}%` }}
              />
            </div>
            <span className="text-xs text-text-primary w-12 text-right tabular-nums">{holding.weight.toFixed(1)}%</span>
          </div>
        ))}
      </div>

      {/* Risk Level */}
      <div className="mt-3 flex items-center justify-between text-xs">
        <span className="text-text-muted">Concentration Level:</span>
        <span className={`font-medium ${
          top1Weight > 20 ? 'text-bearish' : top1Weight > 10 ? 'text-caution' : 'text-bullish'
        }`}>
          {getLabel(top1Weight)}
        </span>
      </div>
    </div>
  )
}