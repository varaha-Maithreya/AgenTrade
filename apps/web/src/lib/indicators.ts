// Shared technical-indicator math. Every function returns an array aligned 1:1
// with the input, using null for bars where the indicator is not yet defined.

export function calculateSma(values: number[], period: number): Array<number | null> {
  let rollingSum = 0
  return values.map((value, index) => {
    rollingSum += value
    if (index >= period) {
      rollingSum -= values[index - period]
    }
    if (index < period - 1) {
      return null
    }
    return rollingSum / period
  })
}

export function calculateBollinger(
  values: number[],
  period = 20,
  stdMultiplier = 2,
): Array<{ middle: number | null; upper: number | null; lower: number | null }> {
  const sma = calculateSma(values, period)
  return values.map((_, index) => {
    const middle = sma[index]
    if (middle == null) {
      return { middle: null, upper: null, lower: null }
    }
    const window = values.slice(index - period + 1, index + 1)
    const variance = window.reduce((sum, point) => sum + (point - middle) ** 2, 0) / period
    const deviation = Math.sqrt(variance)
    return {
      middle,
      upper: middle + deviation * stdMultiplier,
      lower: middle - deviation * stdMultiplier,
    }
  })
}

export function calculateRsi(values: number[], period = 14): Array<number | null> {
  const output: Array<number | null> = new Array(values.length).fill(null)
  if (values.length <= period) {
    return output
  }

  let avgGain = 0
  let avgLoss = 0
  for (let index = 1; index <= period; index += 1) {
    const delta = values[index] - values[index - 1]
    if (delta >= 0) {
      avgGain += delta
    } else {
      avgLoss -= delta
    }
  }
  avgGain /= period
  avgLoss /= period
  output[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)

  for (let index = period + 1; index < values.length; index += 1) {
    const delta = values[index] - values[index - 1]
    avgGain = (avgGain * (period - 1) + Math.max(delta, 0)) / period
    avgLoss = (avgLoss * (period - 1) + Math.max(-delta, 0)) / period
    output[index] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  }

  return output
}

/** EMA seeded with the SMA of the first `period` defined values. Leading nulls are skipped. */
export function calculateEma(values: Array<number | null>, period: number): Array<number | null> {
  const output: Array<number | null> = new Array(values.length).fill(null)
  const smoothing = 2 / (period + 1)
  const seedWindow: number[] = []
  let previous: number | null = null

  values.forEach((value, index) => {
    if (value == null) {
      return
    }
    if (previous == null) {
      seedWindow.push(value)
      if (seedWindow.length === period) {
        previous = seedWindow.reduce((sum, point) => sum + point, 0) / period
        output[index] = previous
      }
      return
    }
    previous = value * smoothing + previous * (1 - smoothing)
    output[index] = previous
  })

  return output
}

export function calculateMacd(values: number[]): {
  line: Array<number | null>
  signal: Array<number | null>
  histogram: Array<number | null>
} {
  const ema12 = calculateEma(values, 12)
  const ema26 = calculateEma(values, 26)
  const line = values.map((_, index) => {
    const fast = ema12[index]
    const slow = ema26[index]
    return fast == null || slow == null ? null : fast - slow
  })
  // Signal is an EMA over the defined MACD values only, so the zero-filled
  // warm-up period no longer drags it toward 0.
  const signal = calculateEma(line, 9)
  const histogram = line.map((value, index) => {
    const sig = signal[index]
    return value == null || sig == null ? null : value - sig
  })
  return { line, signal, histogram }
}
