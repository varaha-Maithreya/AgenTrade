'use client'

import { useEffect, useRef, useState } from 'react'
import type { IChartApi, ISeriesApi, LogicalRange, MouseEventParams, SeriesType, Time, UTCTimestamp } from 'lightweight-charts'
import { baseChartOptions, loadChartLib, LINE_STYLE } from './chart-theme'

export type PanePoint = { time: number; value: number; color?: string }

export type PaneSeries = {
  id: string
  kind: 'line' | 'histogram'
  color: string
  lineWidth?: 1 | 2
  points: PanePoint[]
}

export type PaneLevel = { price: number; color: string; title?: string }

interface IndicatorPaneProps {
  /** The price chart this pane follows. Scrolling and zooming happen there. */
  mainChart: IChartApi | null
  /** Every time slot on the main chart, so logical bar indexes line up exactly. */
  timeline: number[]
  series: PaneSeries[]
  levels?: PaneLevel[]
  fixedRange?: { min: number; max: number }
  legend: React.ReactNode
  height?: number
  precision?: number
}

export function IndicatorPane({ mainChart, timeline, series, levels, fixedRange, legend, height = 120, precision = 2 }: IndicatorPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [chart, setChart] = useState<IChartApi | null>(null)
  const anchorSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null)
  const anchorValuesRef = useRef<Map<number, number>>(new Map())

  useEffect(() => {
    let disposed = false
    let created: IChartApi | null = null
    void loadChartLib().then(({ createChart }) => {
      const container = containerRef.current
      if (disposed || !container) return
      created = createChart(container, {
        ...baseChartOptions(),
        width: container.clientWidth,
        height: container.clientHeight,
        handleScroll: false,
        handleScale: false,
        timeScale: { visible: false, lockVisibleTimeRangeOnResize: true },
      })
      setChart(created)
    })
    return () => {
      disposed = true
      created?.remove()
      setChart(null)
    }
  }, [])

  useEffect(() => {
    if (!chart) return undefined

    const created: Array<ISeriesApi<SeriesType>> = []
    const priceFormat = { type: 'price' as const, precision, minMove: 1 / 10 ** precision }
    const autoscaleInfoProvider = fixedRange
      ? () => ({ priceRange: { minValue: fixedRange.min, maxValue: fixedRange.max } })
      : undefined

    series.forEach((definition, index) => {
      const values = new Map(definition.points.map((point) => [point.time, point]))
      const data = timeline.map((time) => {
        const point = values.get(time)
        if (!point) return { time: time as UTCTimestamp }
        return point.color
          ? { time: time as UTCTimestamp, value: point.value, color: point.color }
          : { time: time as UTCTimestamp, value: point.value }
      })

      const api = definition.kind === 'histogram'
        ? chart.addHistogramSeries({ color: definition.color, priceFormat, priceLineVisible: false, lastValueVisible: false, autoscaleInfoProvider })
        : chart.addLineSeries({
          color: definition.color,
          lineWidth: definition.lineWidth ?? 2,
          priceFormat,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: false,
          autoscaleInfoProvider,
        })
      api.setData(data)
      created.push(api)

      if (index === 0) {
        anchorSeriesRef.current = api
        anchorValuesRef.current = new Map(definition.points.map((point) => [point.time, point.value]))
        levels?.forEach((level) => {
          api.createPriceLine({ price: level.price, color: level.color, lineWidth: 1, lineStyle: LINE_STYLE.dashed, axisLabelVisible: true, title: level.title ?? '' })
        })
      }
    })

    const range = mainChart?.timeScale().getVisibleLogicalRange()
    if (range) chart.timeScale().setVisibleLogicalRange(range)

    return () => {
      anchorSeriesRef.current = null
      created.forEach((api) => {
        try {
          chart.removeSeries(api)
        } catch {
          // chart already disposed
        }
      })
    }
  }, [chart, fixedRange, levels, mainChart, precision, series, timeline])

  useEffect(() => {
    if (!chart || !mainChart) return undefined

    const syncRange = (range: LogicalRange | null) => {
      if (range) chart.timeScale().setVisibleLogicalRange(range)
    }
    const syncCrosshair = (param: MouseEventParams<Time>) => {
      const anchor = anchorSeriesRef.current
      if (!anchor || param.time == null) {
        chart.clearCrosshairPosition()
        return
      }
      const value = anchorValuesRef.current.get(param.time as number)
      if (value == null) {
        chart.clearCrosshairPosition()
        return
      }
      chart.setCrosshairPosition(value, param.time, anchor)
    }

    syncRange(mainChart.timeScale().getVisibleLogicalRange())
    mainChart.timeScale().subscribeVisibleLogicalRangeChange(syncRange)
    mainChart.subscribeCrosshairMove(syncCrosshair)
    return () => {
      try {
        mainChart.timeScale().unsubscribeVisibleLogicalRangeChange(syncRange)
        mainChart.unsubscribeCrosshairMove(syncCrosshair)
      } catch {
        // main chart already disposed
      }
    }
  }, [chart, mainChart])

  return (
    <div className="relative border-t border-white/10" style={{ height }}>
      <div ref={containerRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute left-3 top-1.5 z-10 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono">
        {legend}
      </div>
    </div>
  )
}
