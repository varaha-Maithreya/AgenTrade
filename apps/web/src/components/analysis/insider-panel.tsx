import type { InsiderSummary } from '@/lib/api'
import { formatLargeNumber, formatPrice, formatRelativeTime } from '@/lib/utils'

interface Props {
  data: InsiderSummary | null
}

export function InsiderPanel({ data }: Props) {
  if (!data || data.transactionCount === 0) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4 h-full flex items-center justify-center">
        <span className="text-xs text-text-muted">
          {data ? 'No insider transactions in the last 90 days' : 'Insider data fetches daily at 9am'}
        </span>
      </div>
    )
  }

  const sentimentColor = data.netSentiment === 'bullish' ? 'text-bullish' :
                          data.netSentiment === 'bearish' ? 'text-bearish' :
                          'text-caution'

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4 h-full">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-medium text-text-secondary">Insider Activity</h2>
        <span className={`text-xs font-medium ${sentimentColor}`}>
          {data.netSentiment.toUpperCase()}
        </span>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div className="bg-bullish/10 rounded p-2 text-center">
          <div className="text-lg font-bold text-bullish tabular-nums">{data.totalBuys}</div>
          <div className="text-[10px] text-text-muted">Buys</div>
        </div>
        <div className="bg-bearish/10 rounded p-2 text-center">
          <div className="text-lg font-bold text-bearish tabular-nums">{data.totalSells}</div>
          <div className="text-[10px] text-text-muted">Sells</div>
        </div>
      </div>

      {/* Biggest buy */}
      {data.biggestBuy && (
        <div className="bg-bg-tertiary rounded p-2 mb-3">
          <div className="text-[10px] text-text-muted mb-1">Largest Purchase</div>
          <div className="text-xs font-medium">{data.biggestBuy.name}</div>
          <div className="text-[10px] text-bullish">
            {formatLargeNumber(data.biggestBuy.shares)} shares · {formatPrice(data.biggestBuy.value)}
          </div>
        </div>
      )}

      {/* Recent transactions */}
      <div className="space-y-1.5 max-h-40 overflow-y-auto">
        {data.transactions?.slice(0, 8).map((tx, i) => (
          <div key={i} className="flex items-center justify-between text-[10px]">
            <div className="truncate flex-1">
              <span className={tx.transactionType === 'buy' ? 'text-bullish' : 'text-bearish'}>
                {tx.transactionType === 'buy' ? '▲' : '▼'}
              </span>
              <span className="text-text-secondary ml-1">{tx.insiderName}</span>
            </div>
            <span className="text-text-muted tabular-nums ml-2">
              {formatLargeNumber(tx.shares)} @ {formatPrice(tx.price)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
