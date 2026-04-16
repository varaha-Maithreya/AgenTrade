'use client'

import { useParams } from 'next/navigation'
import { AnalysisWorkspace } from '@/components/analysis/AnalysisWorkspace'

export default function AnalysisPage() {
  const params = useParams<{ ticker: string }>()
  const ticker = String(params?.ticker ?? '')

  return <AnalysisWorkspace ticker={ticker} />
}
