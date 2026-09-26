import type { UTCTimestamp } from 'lightweight-charts'

// lightweight-charts renders every timestamp as UTC. To show US-exchange wall-clock
// times (09:30 open, not 13:30/14:30), intraday timestamps are encoded as
// "New York wall clock expressed as if it were UTC".

const EXCHANGE_TZ = 'America/New_York'
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
const NAIVE_DATETIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/

let exchangeFormatter: Intl.DateTimeFormat | null = null

function getExchangeFormatter(): Intl.DateTimeFormat {
  exchangeFormatter ??= new Intl.DateTimeFormat('en-US', {
    timeZone: EXCHANGE_TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  return exchangeFormatter
}

/** Converts a real Unix instant (seconds) into exchange wall-clock time encoded as UTC. */
export function unixToExchangeTime(seconds: number): UTCTimestamp {
  const parts = getExchangeFormatter().formatToParts(new Date(seconds * 1000))
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  return Math.floor(Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second')) / 1000) as UTCTimestamp
}

/**
 * Parses the date formats our APIs return into chart time:
 * - `YYYY-MM-DD` and midnight-UTC ISO strings → that calendar day
 * - naive `YYYY-MM-DD HH:mm:ss` (FMP intraday, already exchange-local) → wall clock as-is
 * - zoned ISO datetimes → converted to exchange wall clock
 */
export function toChartTime(rawDate: string | null | undefined): UTCTimestamp | null {
  if (!rawDate) return null
  const value = rawDate.trim()

  if (DATE_ONLY.test(value)) {
    const ms = Date.parse(`${value}T00:00:00Z`)
    return Number.isFinite(ms) ? (Math.floor(ms / 1000) as UTCTimestamp) : null
  }

  if (NAIVE_DATETIME.test(value)) {
    const ms = Date.parse(`${value.replace(' ', 'T')}Z`)
    return Number.isFinite(ms) ? (Math.floor(ms / 1000) as UTCTimestamp) : null
  }

  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return null
  const seconds = Math.floor(ms / 1000)
  // Daily bars serialized as `2024-01-05T00:00:00.000Z` are dates, not instants.
  if (seconds % 86400 === 0) return seconds as UTCTimestamp
  return unixToExchangeTime(seconds)
}

/** Adds N weekdays to a chart time (weekends skipped; holidays are not modeled). */
export function addTradingDays(time: number, days: number): UTCTimestamp {
  const date = new Date(time * 1000)
  let remaining = days
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1)
    const weekday = date.getUTCDay()
    if (weekday !== 0 && weekday !== 6) remaining -= 1
  }
  return Math.floor(date.getTime() / 1000) as UTCTimestamp
}

/** Sorts ascending by time, drops non-finite values, and keeps the last point per timestamp. */
export function normalizeSeries<T extends { time: number }>(points: T[], isValid: (point: T) => boolean = () => true): T[] {
  const byTime = new Map<number, T>()
  for (const point of points) {
    if (Number.isFinite(point.time) && point.time > 0 && isValid(point)) byTime.set(point.time, point)
  }
  return [...byTime.values()].sort((left, right) => left.time - right.time)
}

/** True when bars are spaced less than a day apart. */
export function isIntradaySeries(times: number[]): boolean {
  for (let index = 1; index < times.length; index += 1) {
    if (times[index] - times[index - 1] < 86400) return true
  }
  return false
}

export function formatChartTime(time: number, intraday: boolean): string {
  const date = new Date(time * 1000)
  const day = date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: intraday ? undefined : 'numeric' })
  if (!intraday) return day
  const clock = date.toLocaleTimeString('en-US', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${day} ${clock} ET`
}
