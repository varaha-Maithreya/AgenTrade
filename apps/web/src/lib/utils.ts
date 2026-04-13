import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined) return '0.0'
  return score.toFixed(1)
}

export function scoreColor(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'text-text-muted'
  if (score >= 80) return 'text-bullish'
  if (score >= 60) return 'text-bullish/80'
  if (score >= 40) return 'text-caution'
  if (score >= 20) return 'text-bearish/80'
  return 'text-bearish'
}

export function scoreBgColor(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'bg-bg-tertiary border-border'
  if (score >= 80) return 'bg-bullish/10 border-bullish/20 text-bullish'
  if (score >= 60) return 'bg-bullish/5 border-bullish/10 text-bullish/80'
  if (score >= 40) return 'bg-caution/10 border-caution/20 text-caution'
  return 'bg-bearish/10 border-bearish/20 text-bearish'
}

export function formatPercent(val: number | null | undefined): string {
  if (val === null || val === undefined) return '0.00%'
  return (val >= 0 ? '+' : '') + val.toFixed(2) + '%'
}

export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined) return '$0.00'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(price)
}

export function formatLargeNumber(num: number | null | undefined): string {
  if (num === null || num === undefined) return '0'
  if (num >= 1e12) return (num / 1e12).toFixed(2) + 'T'
  if (num >= 1e9) return (num / 1e9).toFixed(2) + 'B'
  if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M'
  if (num >= 1e3) return (num / 1e3).toFixed(1) + 'K'
  return num.toString()
}

export function formatRelativeTime(date: string | Date | null | undefined): string {
  if (!date) return '—'
  const now = new Date()
  const then = new Date(date)
  const diff = now.getTime() - then.getTime()
  
  const seconds = Math.floor(diff / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (days > 0) return `${days}d ago`
  if (hours > 0) return `${hours}h ago`
  if (minutes > 0) return `${minutes}m ago`
  return 'just now'
}

export function changeColor(change: number | null | undefined): string {
  if (change === null || change === undefined) return 'text-text-muted'
  return change >= 0 ? 'text-bullish' : 'text-bearish'
}

export function sentimentColor(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'text-text-muted'
  if (score > 0.2) return 'text-bullish'
  if (score < -0.2) return 'text-bearish'
  return 'text-text-muted'
}
