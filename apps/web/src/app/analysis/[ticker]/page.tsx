import { getAnalysis, type AnalysisData } from '@/lib/api'
import { PriceChart } from '@/components/analysis/price-chart'
import { TechnicalChart } from '@/components/analysis/technical-chart'
import { FactorBreakdown } from '@/components/analysis/factor-breakdown'
import { EntryExit } from '@/components/analysis/entry-exit'
import { TechnicalPanel } from '@/components/analysis/technical-panel'
import { InsiderPanel } from '@/components/analysis/insider-panel'
import { SignalHistory } from '@/components/analysis/signal-history'
import { formatPrice, formatPercent, changeColor, scoreColor, scoreBgColor, formatScore } from '@/lib/utils'
import Link from 'next/link'
import { ArrowLeft, Calculator, Search } from 'lucide-react'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ ticker: string }>
}

export default async function AnalysisPage({ params }: Props) {
  const { ticker } = await params
  let data: AnalysisData | null

  // Handle case where ticker might be undefined or empty
  if (!ticker) {
    return (
      <div className="p-8 text-center">
        <p className="text-text-secondary">No ticker specified</p>
        <Link href="/" className="text-xs text-accent mt-2 inline-block">← Back to dashboard</Link>
      </div>
    )
  }

  try {
    data = await getAnalysis(ticker.toUpperCase(), 365)
  } catch {
    return (
      <div className="p-8 text-center">
        <p className="text-text-secondary">No analysis data for {ticker.toUpperCase()}</p>
        <Link href="/" className="text-xs text-accent mt-2 inline-block">← Back to dashboard</Link>
      </div>
    )
  }

  const { quote, technical, fundamental, multiFactorScore, signals = [], priceHistory = [], insiderActivity, entryExit } = data

  return (
    <div className="p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-text-muted hover:text-text-primary">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold">{ticker.toUpperCase()}</h1>
              <span className="text-sm text-text-secondary">{data.companyName}</span>
              {multiFactorScore && (
                <span className={`text-xs font-medium px-2 py-0.5 rounded border ${scoreBgColor(multiFactorScore.finalScore)}`}>
                  {multiFactorScore.label} · {formatScore(multiFactorScore.finalScore)}
                </span>
              )}
            </div>
            {quote && (
              <div className="flex items-center gap-3 mt-1">
                <span className="text-2xl font-bold tabular-nums">{formatPrice(quote.price)}</span>
                <span className={`text-sm font-medium tabular-nums ${changeColor(quote.change)}`}>
                  {quote.change >= 0 ? '+' : ''}{quote.change?.toFixed(2) ?? '0.00'} ({formatPercent(quote.changePercent ?? 0)})
                </span>
              </div>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          <Link
            href={`/quant?ticker=${ticker.toUpperCase()}`}
            className="flex items-center gap-2 px-3 py-1.5 bg-bg-elevated border border-border hover:border-accent/40 text-[11px] font-medium text-text-secondary hover:text-accent rounded-sm transition-colors"
          >
            <Calculator className="w-3.5 h-3.5" />
            Quant Tools
          </Link>
          <Link
            href={`/analysis`}
            className="flex items-center gap-2 px-3 py-1.5 bg-bg-elevated border border-border hover:border-accent/40 text-[11px] font-medium text-text-secondary hover:text-accent rounded-sm transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            New Analysis
          </Link>
        </div>
      </div>

      {/* Row 1: Price chart + Factor breakdown */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-8">
          <PriceChart history={priceHistory} ticker={ticker} />
        </div>
        <div className="col-span-4">
          <FactorBreakdown mf={multiFactorScore} fundamental={fundamental} />
        </div>
      </div>

      {/* Row 1.5: Animated technical chart */}
      {technical && <TechnicalChart technical={technical} />}

      {/* Row 2: Technical + Entry/Exit + Insider */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-4">
          <TechnicalPanel t={technical} />
        </div>
        <div className="col-span-4">
          <EntryExit data={entryExit} currentPrice={quote?.price} />
        </div>
        <div className="col-span-4">
          <InsiderPanel data={insiderActivity} />
        </div>
      </div>

      {/* Row 3: Signal history */}
      <SignalHistory signals={signals} />
    </div>
  )
}
