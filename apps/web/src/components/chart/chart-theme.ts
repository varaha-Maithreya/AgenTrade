import type { ChartOptions, DeepPartial } from 'lightweight-charts'

// Loaded lazily: lightweight-charts touches `window` and must not run during SSR.
export const loadChartLib = () => import('lightweight-charts')

export const CHART_COLORS = {
  background: '#050b14',
  text: '#93a0bb',
  grid: 'rgba(255,255,255,0.045)',
  border: 'rgba(255,255,255,0.08)',
  crosshair: 'rgba(148,163,184,0.45)',
  up: '#00e699',
  down: '#ff4d4d',
  upVolume: 'rgba(0,230,153,0.28)',
  downVolume: 'rgba(255,77,77,0.28)',
  line: '#7dd3fc',
  sma20: '#f59e0b',
  sma50: '#2dd4bf',
  sma200: '#f472b6',
  bollinger: 'rgba(125,211,252,0.65)',
  bollingerMid: 'rgba(148,163,184,0.7)',
  preMarket: 'rgba(147,160,187,0.7)',
  postMarket: 'rgba(251,191,36,0.7)',
  monte: '#818cf8',
  regression: '#fb923c',
  timesfm: '#c084fc',
  kalman: '#e5e7eb',
  garch: '#f87171',
  rsi: '#a78bfa',
  macd: '#38bdf8',
  macdSignal: '#f59e0b',
  drawing: '#f8fafc',
  trend: '#38bdf8',
} as const

/** Shared price-axis width keeps the main chart and indicator panes horizontally aligned. */
export const PRICE_SCALE_WIDTH = 72

export const LINE_STYLE = { solid: 0, dotted: 1, dashed: 2, largeDashed: 3 } as const

export function baseChartOptions(): DeepPartial<ChartOptions> {
  return {
    autoSize: true,
    layout: {
      background: { color: CHART_COLORS.background },
      textColor: CHART_COLORS.text,
      fontSize: 11,
    },
    grid: {
      vertLines: { color: CHART_COLORS.grid },
      horzLines: { color: CHART_COLORS.grid },
    },
    crosshair: {
      mode: 0, // Normal: follows the mouse instead of snapping to the close
      vertLine: { color: CHART_COLORS.crosshair, width: 1, labelBackgroundColor: '#1e293b' },
      horzLine: { color: CHART_COLORS.crosshair, width: 1, labelBackgroundColor: '#1e293b' },
    },
    rightPriceScale: {
      borderColor: CHART_COLORS.border,
      minimumWidth: PRICE_SCALE_WIDTH,
    },
    timeScale: {
      borderColor: CHART_COLORS.border,
      secondsVisible: false,
      rightOffset: 4,
    },
  }
}
