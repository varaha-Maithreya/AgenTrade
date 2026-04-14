'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { getFmpRealtimeChart, type PricePoint } from '@/lib/api'
import type { IChartApi } from 'lightweight-charts'

interface Props {
  history: PricePoint[]
  ticker: string
}

type Timeframe = '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'
type ChartType = 'candles' | 'line'
type OverlayMode = 'none' | 'monte' | 'regression' | 'both'

interface MonteBandPoint {
  day: number
  p10: number
  p50: number
  p90: number
}

interface RegressionPoint {
  day: number
  date: string
  price: number
  upper95: number
  lower95: number
}

export function PriceChart({ history, ticker }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [timeframe, setTimeframe] = useState<Timeframe>('3M')
  const [chartType, setChartType] = useState<ChartType>('candles')
  const [showSma20, setShowSma20] = useState(true)
  const [showSma50, setShowSma50] = useState(false)
  const [intradayHistory, setIntradayHistory] = useState<PricePoint[]>([])
  const [intradayLoading, setIntradayLoading] = useState(false)
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('none')
  const [overlayHorizon, setOverlayHorizon] = useState(30)
  const [overlayLoading, setOverlayLoading] = useState(false)
  const [overlayError, setOverlayError] = useState<string | null>(null)
  const [animationStep, setAnimationStep] = useState(0)
  const [monteBand, setMonteBand] = useState<MonteBandPoint[]>([])
  const [regressionBand, setRegressionBand] = useState<RegressionPoint[]>([])

  const filteredHistory = useMemo(() => {
    if (timeframe === '1D' || timeframe === '5D') {
      return intradayHistory
    }
    if (!history?.length) return []
    const days = timeframe === '1M' ? 30 : timeframe === '3M' ? 90 : timeframe === '6M' ? 180 : timeframe === '1Y' ? 365 : history.length
    return history.slice(-Math.min(days, history.length))
  }, [history, timeframe, intradayHistory])

  useEffect(() => {
    if (timeframe !== '1D' && timeframe !== '5D') {
      setIntradayHistory([])
      setIntradayLoading(false)
      return
    }

    let cancelled = false

    const loadIntraday = async () => {
      try {
        setIntradayLoading(true)
        const interval = timeframe === '1D' ? '1min' : '5min'
        const bars = await getFmpRealtimeChart(ticker.toUpperCase(), interval, 390)
        if (cancelled) return

        const mapped = (bars ?? [])
          .slice()
          .reverse()
          .map((bar) => ({
            date: bar.date,
            price: Number(bar.close),
            open: Number(bar.open),
            high: Number(bar.high),
            low: Number(bar.low),
            close: Number(bar.close),
            volume: Number(bar.volume || 0),
          }))
          .filter((row) => Number.isFinite(row.close))

        setIntradayHistory(mapped)
      } catch {
        if (!cancelled) setIntradayHistory([])
      } finally {
        if (!cancelled) setIntradayLoading(false)
      }
    }

    void loadIntraday()

    return () => {
      cancelled = true
    }
  }, [ticker, timeframe])

  const withSma = useMemo(() => {
    const windowAvg = (idx: number, len: number, accessor: (p: PricePoint) => number) => {
      if (idx < len - 1) return null
      let sum = 0
      for (let i = idx - len + 1; i <= idx; i++) sum += accessor(filteredHistory[i])
      return sum / len
    }

    return filteredHistory.map((p, idx) => {
      const close = Number.isFinite(p.close) ? p.close : p.price
      return {
        ...p,
        close,
        sma20: windowAvg(idx, 20, (row) => Number.isFinite(row.close) ? row.close : row.price),
        sma50: windowAvg(idx, 50, (row) => Number.isFinite(row.close) ? row.close : row.price),
      }
    })
  }, [filteredHistory])

  const toChartTime = (rawDate: string): any => {
    const hasTime = rawDate.includes(':') || rawDate.includes('T')
    if (hasTime) {
      const parsed = Date.parse(rawDate)
      if (!Number.isNaN(parsed)) {
        return Math.floor(parsed / 1000)
      }
    }
    return rawDate.includes('T') ? rawDate.split('T')[0] : rawDate
  }

  useEffect(() => {
    if (overlayMode === 'none' || !withSma.length) {
      setMonteBand([])
      setRegressionBand([])
      setOverlayError(null)
      setAnimationStep(0)
      return
    }

    const loadOverlays = async () => {
      try {
        setOverlayLoading(true)
        setOverlayError(null)
        const basePrice = withSma.at(-1)?.close ?? withSma.at(-1)?.price ?? 0

        if (overlayMode === 'monte' || overlayMode === 'both') {
          const monteRes = await fetch('/api/quant/montecarlo/stock', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticker: ticker.toUpperCase(), days: overlayHorizon, numSimulations: 2000, currentPrice: basePrice }),
          })
          const montePayload = await monteRes.json() as {
            error?: string
            confidenceBands?: Array<{ day: number; p10: number; p50: number; p90: number }>
          }
          if (montePayload.error) throw new Error(montePayload.error)

          const points = (montePayload.confidenceBands ?? [])
            .filter((row) => row.day > 0)
            .map((row) => ({
              day: row.day,
              p10: basePrice * (1 + row.p10),
              p50: basePrice * (1 + row.p50),
              p90: basePrice * (1 + row.p90),
            }))
          setMonteBand(points)
        } else {
          setMonteBand([])
        }

        if (overlayMode === 'regression' || overlayMode === 'both') {
          const regressionRes = await fetch('/api/quant/regression/forecast', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticker: ticker.toUpperCase(), lookbackDays: 120, forecastDays: overlayHorizon }),
          })
          const regressionPayload = await regressionRes.json() as {
            error?: string
            forecast?: Array<{ day: number; date: string; price: number; upper95: number; lower95: number }>
          }
          if (regressionPayload.error) throw new Error(regressionPayload.error)

          setRegressionBand(regressionPayload.forecast ?? [])
        } else {
          setRegressionBand([])
        }

        setAnimationStep(0)
      } catch (err) {
        setOverlayError(err instanceof Error ? err.message : 'Overlay request failed')
        setMonteBand([])
        setRegressionBand([])
      } finally {
        setOverlayLoading(false)
      }
    }

    void loadOverlays()
  }, [overlayMode, overlayHorizon, ticker, withSma])

  useEffect(() => {
    const maxLen = Math.max(monteBand.length, regressionBand.length)
    if (maxLen <= 0) return

    const timer = window.setInterval(() => {
      setAnimationStep((current) => {
        if (current >= maxLen) {
          window.clearInterval(timer)
          return current
        }
        return current + 1
      })
    }, 35)

    return () => window.clearInterval(timer)
  }, [monteBand, regressionBand])

  useEffect(() => {
    if (!containerRef.current || !withSma.length) return

    let chart: IChartApi | null = null

    async function initChart() {
      const { createChart } = await import('lightweight-charts')
      const container = containerRef.current
      if (!container) return
      const height = Math.max(320, container.clientHeight || 360)

      chart = createChart(container, {
        width: container.clientWidth,
        height,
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
          timeVisible: timeframe !== '1Y' && timeframe !== 'ALL',
          secondsVisible: false,
        },
        rightPriceScale: {
          borderColor: '#2a2a3a',
        },
      })

      const candles = withSma.map(p => ({
        time: toChartTime(p.date),
        open: Number.isFinite(p.open) ? p.open : p.close,
        high: Number.isFinite(p.high) ? p.high : p.close,
        low: Number.isFinite(p.low) ? p.low : p.close,
        close: p.close,
      }))

      if (chartType === 'candles') {
        const candleSeries = chart.addCandlestickSeries({
          upColor: '#22c55e',
          downColor: '#ef4444',
          borderUpColor: '#22c55e',
          borderDownColor: '#ef4444',
          wickUpColor: '#22c55e80',
          wickDownColor: '#ef444480',
          priceLineVisible: true,
        })
        candleSeries.setData(candles)
      } else {
        const lineSeries = chart.addLineSeries({
          color: '#4f6ef7',
          lineWidth: 2,
          priceLineVisible: true,
        })
        lineSeries.setData(candles.map((c) => ({ time: c.time, value: c.close })))
      }

      if (showSma20) {
        const sma20 = chart.addLineSeries({
          color: '#f59e0b',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: true,
        })
        sma20.setData(withSma.filter((p) => p.sma20 != null).map((p) => ({ time: toChartTime(p.date), value: Number(p.sma20) })))
      }

      if (showSma50) {
        const sma50 = chart.addLineSeries({
          color: '#22c55e',
          lineWidth: 1,
          lineStyle: 2,
          priceLineVisible: false,
          lastValueVisible: true,
        })
        sma50.setData(withSma.filter((p) => p.sma50 != null).map((p) => ({ time: toChartTime(p.date), value: Number(p.sma50) })))
      }

      // Volume series
      const volumeSeries = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      })

      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.85, bottom: 0 },
      })

      const volumes = withSma.map(p => ({
        time: toChartTime(p.date),
        value: Number.isFinite(p.volume) ? p.volume : 0,
        color: p.close >= (Number.isFinite(p.open) ? p.open : p.close) ? '#22c55e30' : '#ef444430',
      }))
      volumeSeries.setData(volumes)

      const lastDate = new Date(withSma[withSma.length - 1].date)
      const addDays = (date: Date, days: number) => {
        const d = new Date(date)
        d.setDate(d.getDate() + days)
        return d.toISOString().split('T')[0]
      }
      const lastClose = withSma[withSma.length - 1].close

      if ((overlayMode === 'monte' || overlayMode === 'both') && monteBand.length > 0) {
        const visible = monteBand.slice(0, Math.max(animationStep, 1))
        const p10Series = chart.addLineSeries({ color: '#ef4444', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })
        const p50Series = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
        const p90Series = chart.addLineSeries({ color: '#22c55e', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })

        p10Series.setData([
          { time: toChartTime(withSma[withSma.length - 1].date), value: lastClose },
          ...visible.map((row) => ({ time: addDays(lastDate, row.day), value: row.p10 })),
        ])
        p50Series.setData([
          { time: toChartTime(withSma[withSma.length - 1].date), value: lastClose },
          ...visible.map((row) => ({ time: addDays(lastDate, row.day), value: row.p50 })),
        ])
        p90Series.setData([
          { time: toChartTime(withSma[withSma.length - 1].date), value: lastClose },
          ...visible.map((row) => ({ time: addDays(lastDate, row.day), value: row.p90 })),
        ])
      }

      if ((overlayMode === 'regression' || overlayMode === 'both') && regressionBand.length > 0) {
        const visible = regressionBand.slice(0, Math.max(animationStep, 1))
        const regSeries = chart.addLineSeries({ color: '#a78bfa', lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
        const regUpperSeries = chart.addLineSeries({ color: '#a78bfa80', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })
        const regLowerSeries = chart.addLineSeries({ color: '#a78bfa80', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })

        regSeries.setData([
          { time: toChartTime(withSma[withSma.length - 1].date), value: lastClose },
          ...visible.map((row) => ({ time: row.date, value: row.price })),
        ])
        regUpperSeries.setData([
          { time: toChartTime(withSma[withSma.length - 1].date), value: lastClose },
          ...visible.map((row) => ({ time: row.date, value: row.upper95 })),
        ])
        regLowerSeries.setData([
          { time: toChartTime(withSma[withSma.length - 1].date), value: lastClose },
          ...visible.map((row) => ({ time: row.date, value: row.lower95 })),
        ])
      }

      chart.timeScale().fitContent()
    }

    initChart()

    const handleResize = () => {
      if (chart && containerRef.current) {
        chart.applyOptions({
          width: containerRef.current.clientWidth,
          height: Math.max(320, containerRef.current.clientHeight || 360),
        })
      }
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      if (chart) chart.remove()
    }
  }, [withSma, chartType, timeframe, showSma20, showSma50, overlayMode, monteBand, regressionBand, animationStep])

  if (!withSma.length) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4 h-96 flex items-center justify-center">
        <span className="text-xs text-text-muted">Price history not available yet. Fetches daily at 6pm.</span>
      </div>
    )
  }

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4">
      <div className="mb-3 flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-sm font-medium text-text-secondary">{ticker} Price Chart</h2>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1">
            {(['1D', '5D', '1M', '3M', '6M', '1Y', 'ALL'] as const).map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-1 text-[10px] border transition-colors ${timeframe === tf ? 'border-accent text-accent bg-accent/10' : 'border-border text-text-muted hover:text-text-primary'}`}
              >
                {tf}
              </button>
            ))}
          </div>
          <button
            onClick={() => setChartType(chartType === 'candles' ? 'line' : 'candles')}
            className="px-2 py-1 text-[10px] border border-border text-text-muted hover:text-text-primary transition-colors"
          >
            {chartType === 'candles' ? 'Candles' : 'Line'}
          </button>
          <button
            onClick={() => setShowSma20((v) => !v)}
            className={`px-2 py-1 text-[10px] border transition-colors ${showSma20 ? 'border-caution text-caution bg-caution/10' : 'border-border text-text-muted hover:text-text-primary'}`}
          >
            SMA20
          </button>
          <button
            onClick={() => setShowSma50((v) => !v)}
            className={`px-2 py-1 text-[10px] border transition-colors ${showSma50 ? 'border-bullish text-bullish bg-bullish/10' : 'border-border text-text-muted hover:text-text-primary'}`}
          >
            SMA50
          </button>
          <div className="h-4 w-px bg-border mx-1" />
          {(['none', 'monte', 'regression', 'both'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setOverlayMode(mode)}
              className={`px-2 py-1 text-[10px] border transition-colors uppercase ${overlayMode === mode ? 'border-accent text-accent bg-accent/10' : 'border-border text-text-muted hover:text-text-primary'}`}
            >
              {mode === 'none' ? 'No Quant' : mode}
            </button>
          ))}
          <div className="flex items-center gap-1 ml-1">
            {[15, 30, 60].map((h) => (
              <button
                key={h}
                onClick={() => setOverlayHorizon(h)}
                className={`px-2 py-1 text-[10px] border transition-colors ${overlayHorizon === h ? 'border-caution text-caution bg-caution/10' : 'border-border text-text-muted hover:text-text-primary'}`}
              >
                {h}d
              </button>
            ))}
          </div>
        </div>
      </div>
      {(intradayLoading || overlayLoading || overlayError) && (
        <div className="mb-2 text-[10px]">
          {intradayLoading ? (
            <span className="text-accent">Loading real-time intraday bars...</span>
          ) : overlayLoading ? (
            <span className="text-accent">Loading quant overlays...</span>
          ) : (
            <span className="text-bearish">Overlay error: {overlayError}</span>
          )}
        </div>
      )}
      <div ref={containerRef} className="rounded overflow-hidden h-[360px]" />
    </div>
  )
}
