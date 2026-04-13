'use client'

import React from 'react'
import useSWR from 'swr'
import { swrFetcher } from '@/lib/api'

interface CorrelationMatrixProps {
  tickers: string[]
}

export function CorrelationMatrix({ tickers }: CorrelationMatrixProps) {
  const { data, error, isLoading } = useSWR(
    tickers.length >= 2 ? `/api/quant/correlation?tickers=${tickers.join(',')}` : null,
    swrFetcher
  )

  if (tickers.length < 2) {
    return (
      <div className="text-xs text-text-muted italic">
        Need at least 2 holdings to show correlation.
      </div>
    )
  }

  if (isLoading) return <div className="h-48 flex items-center justify-center text-xs text-text-muted">Loading correlation...</div>
  if (error || !data || data.error) return <div className="text-xs text-bearish">Error loading correlation data.</div>

  const matrix = data.matrix as number[][]
  const labels = data.tickers as string[]

  const getBgColor = (val: number) => {
    if (val > 0.8) return 'bg-bearish/40'
    if (val > 0.5) return 'bg-warning/40'
    if (val < 0.2) return 'bg-bullish/40'
    return 'bg-bg-primary'
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[10px] border-collapse">
        <thead>
          <tr>
            <th className="p-1 border border-border"></th>
            {labels.map(t => (
              <th key={t} className="p-1 border border-border text-text-primary">{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((t1, i) => (
            <tr key={t1}>
              <th className="p-1 border border-border text-text-primary text-left">{t1}</th>
              {labels.map((t2, j) => {
                const val = matrix[i][j]
                return (
                  <td
                    key={`${t1}-${t2}`}
                    className={`p-1 border border-border text-center font-medium ${getBgColor(val)} text-text-primary`}
                    title={`${t1} vs ${t2}: ${val.toFixed(2)}`}
                  >
                    {val.toFixed(2)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex gap-4 text-[10px]">
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 bg-bearish/40 rounded-sm" />
          <span className="text-text-muted">High (&gt;0.8)</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 bg-warning/40 rounded-sm" />
          <span className="text-text-muted">Moderate</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 bg-bullish/40 rounded-sm" />
          <span className="text-text-muted">Low (&lt;0.2)</span>
        </div>
      </div>
    </div>
  )
}
