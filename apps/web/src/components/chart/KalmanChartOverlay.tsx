'use client'

import { useEffect, useRef } from 'react'
import type { IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import type { KalmanResult, PricePoint } from '@/lib/api'

interface KalmanChartOverlayProps {
  kalmanResult: KalmanResult | null
  hydratedBars: (PricePoint & {
    sma20?: number | null
    sma50?: number | null
    sma200?: number | null
    bollingerUpper?: number | null
    bollingerMiddle?: number | null
    bollingerLower?: number | null
    rsi14?: number | null
    macdLine?: number | null
    macdSignal?: number | null
    macdHistogram?: number | null
  })[]
  chartApi: IChartApi | null
  chartVersion?: number
}

function toUtcTimestamp(rawDate: string): UTCTimestamp {
  const normalized = rawDate.includes('T') || rawDate.includes(':') ? rawDate : `${rawDate}T00:00:00.000Z`
  return Math.floor(new Date(normalized).getTime() / 1000) as UTCTimestamp
}

export function KalmanChartOverlay({
  kalmanResult,
  hydratedBars,
  chartApi,
  chartVersion,
}: KalmanChartOverlayProps) {
  const kalmanSeriesRef = useRef<ISeriesApi<'Line'> | null>(null)

  useEffect(() => {
    // Clean up old series when effect runs
    if (kalmanSeriesRef.current && chartApi) {
      try {
        chartApi.removeSeries(kalmanSeriesRef.current)
      } catch {
        // Series may have already been removed
      }
      kalmanSeriesRef.current = null
    }

    // Early exit if missing dependencies
    if (!chartApi || !kalmanResult) {
      return undefined
    }

    // Extract history array
    const kalmanHistory = kalmanResult.history
    if (!kalmanHistory || kalmanHistory.length === 0) {
      return undefined
    }

    // Create orange dashed line series
    let kalmanSeries
    try {
      kalmanSeries = chartApi.addLineSeries({
        color: '#f97316',
        lineWidth: 2,
        lineStyle: 2, // Dashed
        priceLineVisible: false,
        lastValueVisible: true,
      })
    } catch {
      // chartApi was disposed (chart was recreated) — next render cycle will retry with the new chart
      return undefined
    }

    // Map history to chart data points
    const kalmanData = kalmanHistory.map((point: any) => ({
      time: toUtcTimestamp(point.date.includes('T') ? point.date : `${point.date}T00:00:00.000Z`),
      value: Number(point.filtered),
    }))

    // Set data on series
    kalmanSeries.setData(kalmanData)
    kalmanSeriesRef.current = kalmanSeries

    // Cleanup on unmount or when dependencies change
    return () => {
      if (kalmanSeriesRef.current && chartApi) {
        try {
          chartApi.removeSeries(kalmanSeriesRef.current)
        } catch {
          // Series may have already been removed
        }
        kalmanSeriesRef.current = null
      }
    }
  }, [kalmanResult, chartApi, chartVersion])

  return null
}
