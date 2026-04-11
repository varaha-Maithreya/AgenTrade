import { clsx, type ClassValue } from 'clsx'

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs)
}

export function formatScore(score: number | undefined | null): string {
  if (score == null || isNaN(score)) return '—'
  return score.toFixed(0)
}

export function formatPercent(value: number | undefined | null): string {
  if (value == null || isNaN(value)) return '—'
  const sign = value >= 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}

export function formatPrice(price: number | undefined | null): string {
  if (price == null || isNaN(price)) return '—'
  return price.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export function formatLargeNumber(n: number | undefined | null): string {
  if (n == null || isNaN(n)) return '—'
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return n.toString()
}

export function formatRelativeTime(dateStr: string): string {
  const now = Date.now()
  const date = new Date(dateStr).getTime()
  const diff = now - date

  if (diff < 60000) return 'just now'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`
  return `${Math.floor(diff / 86400000)}d ago`
}

export function scoreColor(score: number): string {
  if (score >= 80) return 'text-bullish'
  if (score >= 65) return 'text-bullish/80'
  if (score >= 45) return 'text-caution'
  if (score >= 35) return 'text-bearish/80'
  return 'text-bearish'
}

export function scoreBgColor(score: number): string {
  if (score >= 80) return 'bg-bullish/15 text-bullish border-bullish/30'
  if (score >= 65) return 'bg-bullish/10 text-bullish/80 border-bullish/20'
  if (score >= 45) return 'bg-caution/10 text-caution border-caution/20'
  if (score >= 35) return 'bg-bearish/10 text-bearish/80 border-bearish/20'
  return 'bg-bearish/15 text-bearish border-bearish/30'
}

export function labelColor(label: string): string {
  switch (label) {
    case 'STRONG_BUY': return 'text-bullish'
    case 'BUY': return 'text-bullish/80'
    case 'WATCH': return 'text-caution'
    case 'SELL': return 'text-bearish/80'
    case 'STRONG_SELL': return 'text-bearish'
    default: return 'text-text-secondary'
  }
}

export function sentimentColor(sentiment: number): string {
  if (sentiment > 0.3) return 'text-bullish'
  if (sentiment > 0) return 'text-bullish/70'
  if (sentiment > -0.3) return 'text-bearish/70'
  return 'text-bearish'
}

export function changeColor(change: number): string {
  return change >= 0 ? 'text-bullish' : 'text-bearish'
}
