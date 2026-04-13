import type { MacroAnalysis } from '@/lib/api'
import { formatRelativeTime } from '@/lib/utils'
import Link from 'next/link'

interface Props {
  analysis: MacroAnalysis
}

export function MacroCard({ analysis }: Props) {
  return (
    <div className="bg-bg-card border border-border rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2 mb-1">
          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
            analysis.severity === 'critical' ? 'bg-bearish/20 text-bearish' :
            analysis.severity === 'high' ? 'bg-caution/20 text-caution' :
            'bg-info/20 text-info'
          }`}>
            {analysis.severity.toUpperCase()}
          </span>
          <span className="text-[10px] text-text-muted bg-bg-tertiary px-1.5 py-0.5 rounded">
            {analysis.eventType}
          </span>
          <span className="text-[10px] text-text-muted ml-auto">
            {formatRelativeTime(analysis.analyzedAt)}
          </span>
        </div>
        <h3 className="text-sm font-medium">{analysis.eventTitle}</h3>
        <p className="text-xs text-text-secondary mt-1">{analysis.headline}</p>
      </div>

      <div className="grid grid-cols-12 gap-0 divide-x divide-border-subtle">
        {/* Causal Chain */}
        <div className="col-span-4 p-4">
          <div className="text-[10px] font-medium text-text-muted mb-2">CAUSAL CHAIN</div>
          <div className="space-y-2">
            {analysis.causalSteps.map(step => (
              <div key={step.step} className="flex gap-2">
                <div className="flex-shrink-0 w-5 h-5 rounded-full bg-accent/20 text-accent text-[10px] flex items-center justify-center font-bold">
                  {step.step}
                </div>
                <div className="text-[10px]">
                  <div className="text-text-primary">{step.cause}</div>
                  <div className="text-text-muted">→ {step.effect}</div>
                  <div className="text-text-muted/60">{step.timeline}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Sector Impacts */}
        <div className="col-span-4 p-4">
          <div className="text-[10px] font-medium text-text-muted mb-2">SECTOR IMPACTS</div>
          <div className="space-y-2">
            {analysis.sectorImpacts.map((impact, i) => (
              <div key={i} className="text-[10px]">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{impact.sector}</span>
                  <span className={`font-bold ${
                    impact.direction === 'bullish' ? 'text-bullish' :
                    impact.direction === 'bearish' ? 'text-bearish' :
                    'text-caution'
                  }`}>
                    {impact.direction.toUpperCase()}
                  </span>
                </div>
                <div className="text-text-muted">{impact.reasoning}</div>
                {impact.topPick && (
                  <Link href={`/analysis/${impact.topPick}`} className="text-accent hover:underline">
                    Top pick: {impact.topPick}
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Portfolio + Watchlist */}
        <div className="col-span-4 p-4">
          {/* Portfolio Exposure */}
          <div className="mb-3">
            <div className="text-[10px] font-medium text-text-muted mb-1">PORTFOLIO EXPOSURE</div>
            <div className={`text-xs font-medium ${
              analysis.portfolioExposure.overallRisk === 'high' ? 'text-bearish' :
              analysis.portfolioExposure.overallRisk === 'medium' ? 'text-caution' :
              'text-bullish'
            }`}>
              Risk: {analysis.portfolioExposure.overallRisk?.toUpperCase()}
            </div>
            {analysis.portfolioExposure.suggestions?.map((s: string, i: number) => (
              <div key={i} className="text-[10px] text-text-secondary mt-1">• {s}</div>
            ))}
          </div>

          {/* Watchlist */}
          {analysis.watchlistTickers?.length > 0 && (
            <div className="mb-3">
              <div className="text-[10px] font-medium text-text-muted mb-1">WATCH THESE</div>
              <div className="flex flex-wrap gap-1">
                {analysis.watchlistTickers.map(t => (
                  <Link
                    key={t}
                    href={`/analysis/${t}`}
                    className="text-[10px] font-bold text-accent bg-accent/10 px-1.5 py-0.5 rounded hover:bg-accent/20"
                  >
                    {t}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Key Risks */}
          {analysis.keyRisks?.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-text-muted mb-1">KEY RISKS</div>
              {analysis.keyRisks.map((r, i) => (
                <div key={i} className="text-[10px] text-caution">⚠ {r}</div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
