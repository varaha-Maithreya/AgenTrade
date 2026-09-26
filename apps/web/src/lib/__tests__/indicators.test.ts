import { describe, expect, it } from 'vitest'
import { calculateBollinger, calculateEma, calculateMacd, calculateRsi, calculateSma } from '../indicators'
import { addTradingDays, isIntradaySeries, normalizeSeries, toChartTime, unixToExchangeTime } from '@/components/chart/chart-time'

describe('indicators', () => {
  it('SMA is null during warm-up then averages the window', () => {
    expect(calculateSma([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5])
  })

  it('Bollinger bands are symmetric around the SMA', () => {
    const bands = calculateBollinger([2, 4, 4, 4, 5, 5, 7, 9], 8, 2)
    expect(bands[7].middle).toBe(5)
    expect(bands[7].upper).toBeCloseTo(9)
    expect(bands[7].lower).toBeCloseTo(1)
    expect(bands[6].middle).toBeNull()
  })

  it('RSI is 100 for a monotonic rise and stays within 0-100', () => {
    const rising = Array.from({ length: 30 }, (_, i) => 100 + i)
    expect(calculateRsi(rising)[29]).toBe(100)
    const noisy = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i) * 5)
    calculateRsi(noisy).forEach((value) => {
      if (value != null) {
        expect(value).toBeGreaterThanOrEqual(0)
        expect(value).toBeLessThanOrEqual(100)
      }
    })
  })

  it('EMA skips leading nulls when seeding', () => {
    const ema = calculateEma([null, null, 1, 2, 3], 2)
    expect(ema).toEqual([null, null, null, 1.5, 2.5])
  })

  it('MACD signal starts only once 9 MACD values exist (no zero-filled warm-up)', () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i * 0.5)
    const { line, signal, histogram } = calculateMacd(closes)
    expect(line[24]).toBeNull()
    expect(line[25]).not.toBeNull()
    expect(signal[32]).toBeNull()
    expect(signal[33]).not.toBeNull()
    expect(histogram[59]).toBeCloseTo((line[59] ?? 0) - (signal[59] ?? 0))
  })
})

describe('chart time helpers', () => {
  it('treats date-only and midnight-UTC strings as the same calendar day', () => {
    expect(toChartTime('2024-01-05')).toBe(Date.UTC(2024, 0, 5) / 1000)
    expect(toChartTime('2024-01-05T00:00:00.000Z')).toBe(Date.UTC(2024, 0, 5) / 1000)
  })

  it('keeps naive intraday timestamps as exchange wall clock', () => {
    expect(toChartTime('2024-01-05 09:30:00')).toBe(Date.UTC(2024, 0, 5, 9, 30) / 1000)
  })

  it('converts real instants to New York wall clock', () => {
    // 14:30 UTC in January is 09:30 EST
    expect(unixToExchangeTime(Date.UTC(2024, 0, 5, 14, 30) / 1000)).toBe(Date.UTC(2024, 0, 5, 9, 30) / 1000)
    // 13:30 UTC in July is 09:30 EDT
    expect(unixToExchangeTime(Date.UTC(2024, 6, 5, 13, 30) / 1000)).toBe(Date.UTC(2024, 6, 5, 9, 30) / 1000)
  })

  it('returns null for unparseable dates', () => {
    expect(toChartTime('not a date')).toBeNull()
    expect(toChartTime('')).toBeNull()
  })

  it('skips weekends when adding trading days', () => {
    const friday = Date.UTC(2024, 0, 5) / 1000
    expect(addTradingDays(friday, 1)).toBe(Date.UTC(2024, 0, 8) / 1000)
    expect(addTradingDays(friday, 5)).toBe(Date.UTC(2024, 0, 12) / 1000)
  })

  it('sorts and de-duplicates series points (lightweight-charts requires strictly ascending time)', () => {
    const result = normalizeSeries([{ time: 3, v: 'a' }, { time: 1, v: 'b' }, { time: 3, v: 'c' }, { time: 0, v: 'd' }])
    expect(result).toEqual([{ time: 1, v: 'b' }, { time: 3, v: 'c' }])
  })

  it('detects intraday spacing', () => {
    expect(isIntradaySeries([0, 86400, 172800])).toBe(false)
    expect(isIntradaySeries([0, 300, 600])).toBe(true)
  })
})
