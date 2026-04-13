'use client'

import { useEffect, useRef } from 'react'
import type { PricePoint } from '@/lib/api'
import type { IChartApi } from 'lightweight-charts'

interface Props {
  history: PricePoint[]
  ticker: string
}

export function PriceChart({ history, ticker }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!containerRef.current || !history?.length) return

    let chart: IChartApi | null = null

    async function initChart() {
      const { createChart } = await import('lightweight-charts')

      chart = createChart(containerRef.current!, {
        width: containerRef.current!.clientWidth,
        height: 360,
        layout: {
          background: { color: '#13131d' },
          textColor: '#8888a0',
          fontSize: 11,
        },
        grid: {
          vertLines: { color: '#1e1e2e' },
          horzLines: { color: '#1e1e2e' },
        },
        crosshair: {
          vertLine: { color: '#3b82f650', width: 1 },
          horzLine: { color: '#3b82f650', width: 1 },
        },
        timeScale: {
          borderColor: '#2a2a3a',
          timeVisible: false,
        },
        rightPriceScale: {
          borderColor: '#2a2a3a',
        },
      })

      // Candlestick series
      const candleSeries = chart.addCandlestickSeries({
        upColor: '#22c55e',
        downColor: '#ef4444',
        borderUpColor: '#22c55e',
        borderDownColor: '#ef4444',
        wickUpColor: '#22c55e80',
        wickDownColor: '#ef444480',
      })

      const candles = history.map(p => ({
        time: p.date.split('T')[0],
        open: p.open,
        high: p.high,
        low: p.low,
        close: p.close,
      }))
      candleSeries.setData(candles)

      // Volume series
      const volumeSeries = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      })

      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.85, bottom: 0 },
      })

      const volumes = history.map(p => ({
        time: p.date.split('T')[0],
        value: p.volume,
        color: p.close >= p.open ? '#22c55e30' : '#ef444430',
      }))
      volumeSeries.setData(volumes)

      chart.timeScale().fitContent()
    }

    initChart()

    const handleResize = () => {
      if (chart && containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth })
      }
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      if (chart) chart.remove()
    }
  }, [history])

  if (!history?.length) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4 h-96 flex items-center justify-center">
        <span className="text-xs text-text-muted">Price history not available yet. Fetches daily at 6pm.</span>
      </div>
    )
  }

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4">
      <h2 className="text-sm font-medium text-text-secondary mb-3">{ticker} — 30 Day Chart</h2>
      <div ref={containerRef} className="rounded overflow-hidden" />
    </div>
  )
}
