'use client'

import { useMemo } from 'react'
import { usePortfolio } from '@/components/portfolio/PortfolioContext'

interface CorrelationMatrixProps {
  tickers: string[]
  matrix: number[][]
}

export function CorrelationMatrix({ tickers, matrix }: CorrelationMatrixProps) {
  const cellSize = 40
  const gridSize = tickers.length

  const getColor = (corr: number) => {
    const abs = Math.abs(corr)
    if (corr > 0) {
      return `rgba(34, 197, 94, ${abs * 0.8})`
    } else if (corr < 0) {
      return `rgba(239, 68, 68, ${abs * 0.8})`
    }
    return 'rgba(100, 100, 120, 0.3)'
  }

  if (!tickers.length || !matrix.length) {
    return (
      <div className="bg-bg-secondary rounded-lg border border-border p-4">
        <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
          Correlation Matrix
        </h3>
        <p className="text-xs text-text-muted">Add holdings to see correlation analysis</p>
      </div>
    )
  }

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
        Correlation Matrix
      </h3>
      <div className="overflow-x-auto">
        <div 
          className="grid gap-1"
          style={{ 
            gridTemplateColumns: `auto repeat(${gridSize}, ${cellSize}px)` 
          }}
        >
          {/* Header row */}
          <div />
          {tickers.map(t => (
            <div key={t} className="text-[10px] text-text-muted text-center truncate" style={{ width: cellSize }}>
              {t.slice(0, 4)}
            </div>
          ))}
          
          {/* Data rows */}
          {tickers.map((rowTicker, rowIdx) => (
            <>
              <div key={`label-${rowIdx}`} className="text-[10px] text-text-muted truncate flex items-center">
                {rowTicker.slice(0, 4)}
              </div>
              {tickers.map((_, colIdx) => {
                const corr = matrix[rowIdx]?.[colIdx] ?? 0
                return (
                  <div
                    key={`${rowIdx}-${colIdx}`}
                    className="rounded text-[10px] font-medium flex items-center justify-center transition-all hover:scale-110"
                    style={{
                      width: cellSize,
                      height: cellSize - 4,
                      backgroundColor: getColor(corr),
                      color: Math.abs(corr) > 0.5 ? 'white' : 'inherit',
                    }}
                    title={`${rowTicker} vs ${tickers[colIdx]}: ${corr.toFixed(2)}`}
                  >
                    {corr.toFixed(2)}
                  </div>
                )
              })}
            </>
          ))}
        </div>
      </div>
      
      {/* Legend */}
      <div className="mt-3 flex items-center justify-center gap-4 text-[10px]">
        <span className="flex items-center gap-1">
          <span className="w-3 h-3 rounded bg-bearish" />
          Negative
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-3 rounded bg-neutral" />
          None
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-3 rounded bg-bullish" />
          Positive
        </span>
      </div>
    </div>
  )
}