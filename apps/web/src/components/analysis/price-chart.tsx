'use client'

import type { AnalysisData, PricePoint } from '@/lib/api'
import { ProMarketChart } from '@/components/chart/pro-market-chart'

interface Props {
  history: PricePoint[]
  ticker: string
  analysis?: Partial<AnalysisData> | null
}

export function PriceChart({ history, ticker, analysis }: Props) {
  return <ProMarketChart ticker={ticker} history={history} analysis={analysis} mode="analysis" />
}