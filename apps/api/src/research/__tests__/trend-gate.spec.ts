import { Bar } from '../../quant/backtest-engine'
import { evaluateGate, trendRuleActions } from '../trend-gate'

function series(n: number, f: (i: number) => number) {
  const bars: Bar[] = []
  const volumes: number[] = []
  const d = new Date(Date.UTC(2010, 0, 4))
  for (let i = 0; i < n; i++) {
    const c = f(i)
    bars.push({ date: new Date(d), open: c, high: c * 1.01, low: c * 0.99, close: c })
    volumes.push(i % 30 === 0 ? 3e6 : 1e6 + (i % 7) * 1e4)
    d.setUTCDate(d.getUTCDate() + (d.getUTCDay() === 5 ? 3 : 1))
  }
  return { bars, volumes }
}

describe('trend gate', () => {
  it('refuses tickers with less than 5 years of history', () => {
    const { bars, volumes } = series(600, i => 100 + i * 0.1)
    const g = evaluateGate('NEW', bars, volumes)
    expect(g.pass).toBe(false)
    expect(g.reasons[0]).toMatch(/years of history/)
  })

  it('only buys after a volume spike in an uptrend, and exits below the 200-day average', () => {
    const { bars, volumes } = series(900, i => (i < 600 ? 100 * Math.exp(0.0008 * i) * (1 + 0.01 * Math.sin(i / 3)) : 100 * Math.exp(0.0008 * 600 - 0.003 * (i - 600))))
    const actions = trendRuleActions(bars, volumes)
    const buys = actions.map((a, i) => (a === 'BUY' ? i : -1)).filter(i => i >= 0)
    const sells = actions.map((a, i) => (a === 'SELL' ? i : -1)).filter(i => i >= 0)
    expect(buys.length).toBeGreaterThan(0)
    for (const i of buys) expect(volumes[i]).toBeGreaterThan(2e6)
    expect(sells.some(i => i > 600)).toBe(true)
  })

  it('gives reasons either way on a long history', () => {
    const { bars, volumes } = series(2600, i => 100 * Math.exp(0.0004 * i + 0.15 * Math.sin(i / 120)) * (1 + 0.01 * Math.sin(i / 3)))
    const g = evaluateGate('LONG', bars, volumes)
    expect(g.years).toBeGreaterThan(9)
    expect(g.rule).not.toBeNull()
    expect(g.heldOut).not.toBeNull()
    expect(g.reasons.length).toBeGreaterThan(0)
  })
})
