import {
  Bar, simulate, equityMetrics, maCrossActions, signalFollowActions, simulatePortfolio, splitPeriods,
} from '../backtest-engine'

const day = (i: number) => new Date(Date.UTC(2020, 0, 1) + i * 86_400_000)

function bars(closes: number[], opens?: number[], lows?: number[]): Bar[] {
  return closes.map((c, i) => ({
    date: day(i),
    open: opens?.[i] ?? c,
    high: c,
    low: lows?.[i] ?? c,
    close: c,
  }))
}

const noCosts = { slippage: 0, spread: 0, commission: 0 }

describe('simulate', () => {
  it('fills a decision at the next bar open, not the signal close', () => {
    const b = bars([100, 110, 120], [100, 105, 120])
    const sim = simulate(b, ['BUY', null, null], { initialCapital: 1000, costs: noCosts })

    expect(sim.trades).toHaveLength(1)
    expect(sim.trades[0].entryPrice).toBe(105)
    expect(sim.trades[0].exitReason).toBe('end')
    // 1000/105 shares sold at 120
    expect(sim.equity[2].equity).toBeCloseTo((1000 / 105) * 120, 6)
  })

  it('charges slippage, spread and commission on both fills', () => {
    const b = bars([100, 100, 100])
    const sim = simulate(b, ['BUY', 'SELL', null], {
      initialCapital: 1000, costs: { slippage: 0.001, spread: 0.002, commission: 1 },
    })

    expect(sim.trades).toHaveLength(1)
    expect(sim.trades[0].pnl).toBeLessThan(-2) // two commissions plus price costs
    expect(sim.equity[sim.equity.length - 1].equity).toBeLessThan(1000)
  })

  it('marks open positions to market so drawdown includes unrealised losses', () => {
    const b = bars([100, 100, 50, 100, 100])
    const sim = simulate(b, ['BUY', null, null, null, null], { initialCapital: 1000, costs: noCosts })
    const m = equityMetrics(sim.equity, 1000)

    expect(m.totalReturn).toBeCloseTo(0, 6)
    expect(m.maxDrawdown).toBeCloseTo(50, 6)
  })

  it('exits at the stop price, or at the open when the price gaps through it', () => {
    const intraday = simulate(
      bars([100, 100, 95], [100, 100, 99], [100, 100, 85]),
      ['BUY', null, null], { initialCapital: 1000, costs: noCosts, stopLossPct: 0.1 },
    )
    expect(intraday.trades[0].exitReason).toBe('stop')
    expect(intraday.trades[0].exitPrice).toBeCloseTo(90, 6)

    const gap = simulate(
      bars([100, 100, 80], [100, 100, 80], [100, 100, 78]),
      ['BUY', null, null], { initialCapital: 1000, costs: noCosts, stopLossPct: 0.1 },
    )
    expect(gap.trades[0].exitPrice).toBeCloseTo(80, 6)
  })

  it('only invests the allocation fraction', () => {
    const sim = simulate(bars([100, 100, 200]), ['BUY', null, null], { initialCapital: 1000, costs: noCosts, allocation: 0.25 })
    expect(sim.equity[2].equity).toBeCloseTo(1250, 6)
  })
})

describe('signalFollowActions', () => {
  it('acts on a signal from day D at the open of day D+1', () => {
    const b = bars([100, 100, 100])
    const actions = signalFollowActions(b, [{ generatedAt: new Date(day(1).getTime() + 15 * 3600_000), label: 'BUY' }])
    expect(actions).toEqual([null, 'BUY', null])
  })

  it('ignores signals before the first bar', () => {
    const b = bars([100, 100])
    expect(signalFollowActions(b, [{ generatedAt: day(-3), label: 'BUY' }])).toEqual([null, null])
  })
})

describe('maCrossActions', () => {
  it('emits a BUY when the fast average crosses above the slow one', () => {
    const closes = [...Array(60).fill(100), ...Array(30).fill(0).map((_, i) => 101 + i)]
    const actions = maCrossActions(bars(closes), 5, 20)
    expect(actions).toContain('BUY')
    expect(actions.indexOf('BUY')).toBeGreaterThanOrEqual(60)
  })
})

describe('splitPeriods', () => {
  it('measures the held-out tail separately', () => {
    const equity = Array.from({ length: 10 }, (_, i) => ({ date: `2020-01-${String(i + 1).padStart(2, '0')}`, equity: i < 7 ? 100 + i * 10 : 160 }))
    const split = splitPeriods(equity, 0.3)!
    expect(split.splitDate).toBe('2020-01-08')
    expect(split.inSample.totalReturn).toBeGreaterThan(0)
    expect(split.outOfSample.totalReturn).toBeCloseTo(0, 6)
  })
})

describe('simulatePortfolio', () => {
  it('starts when every ticker has data and tracks weighted value', () => {
    const a = bars([100, 100, 200, 200])
    const bTicker = bars([50, 50, 50]).map((x, i) => ({ ...x, date: day(i + 1) }))
    const out = simulatePortfolio({ A: a, B: bTicker }, { A: 1, B: 1 }, { initialCapital: 1000, costs: noCosts })

    expect(out.startDate).toBe('2020-01-02')
    expect(out.equity).toHaveLength(3)
    expect(out.equity[1].equity).toBeCloseTo(1500, 6) // A doubled, B flat, 50/50
  })

  it('rebalancing back to target weights changes the path', () => {
    const a = bars([100, 200, 100, 200, 100].map(x => x))
    a.forEach((x, i) => (x.date = new Date(Date.UTC(2020, i, 1))))
    const c = bars([100, 100, 100, 100, 100])
    c.forEach((x, i) => (x.date = new Date(Date.UTC(2020, i, 1))))
    const none = simulatePortfolio({ A: a, C: c }, { A: 0.5, C: 0.5 }, { initialCapital: 1000, costs: noCosts })
    const monthly = simulatePortfolio({ A: a, C: c }, { A: 0.5, C: 0.5 }, { initialCapital: 1000, rebalance: 'monthly', costs: noCosts })

    expect(none.equity[4].equity).toBeCloseTo(1000, 6)
    expect(monthly.equity[4].equity).not.toBeCloseTo(1000, 2)
  })
})
