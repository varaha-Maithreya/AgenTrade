import type { OverviewData } from '@/lib/api'
import { formatScore, scoreColor } from '@/lib/utils'
import Link from 'next/link'

interface Props {
  data: OverviewData
}

export function MarketOverview({ data }: Props) {
  const score = data.globalSentimentScore ?? data.globalSentiment ?? 50
  const label = data.globalLabel ?? data.globalDirection ?? 'neutral'

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-medium text-text-secondary">Market Sentiment</h2>
        <span className={`text-xs font-medium px-2 py-0.5 rounded ${
          score >= 60 ? 'bg-bullish/15 text-bullish' :
          score >= 40 ? 'bg-caution/15 text-caution' :
          'bg-bearish/15 text-bearish'
        }`}>
          {label}
        </span>
      </div>

      {/* Global score gauge */}
      <div className="flex items-end gap-4 mb-4">
        <div className={`text-4xl font-bold tabular-nums ${scoreColor(score)}`}>
          {formatScore(score)}
        </div>
        <div className="text-xs text-text-muted pb-1">/ 100</div>
      </div>

      {/* Score bar */}
      <div className="w-full h-2 bg-bg-tertiary rounded-full overflow-hidden mb-4">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            score >= 60 ? 'bg-bullish' : score >= 40 ? 'bg-caution' : 'bg-bearish'
          }`}
          style={{ width: `${score}%` }}
        />
      </div>

      {/* Sector summary */}
      <div className="grid grid-cols-3 gap-3">
        {(data.sectorHeatmap ?? []).slice(0, 6).map(sector => (
          <Link key={sector.slug} href={`/sector/${sector.slug}`} className="text-xs group">
            <div className="text-text-muted truncate group-hover:text-accent transition-colors">{sector.sectorName ?? sector.name}</div>
            <div className={`font-medium tabular-nums ${scoreColor(sector.avgScore ?? sector.score ?? 50)}`}>
              {formatScore(sector.avgScore ?? sector.score ?? 50)}
              <span className="text-text-muted ml-1">
                ({sector.articleCount ?? sector.signalCount ?? 0})
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
