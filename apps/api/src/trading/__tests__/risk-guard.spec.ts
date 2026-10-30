import { AccountSnapshot, DEFAULT_LIMITS, checkOrder, sizePosition, accountHalts, triggeredStops, limitsFromEnv } from '../risk-guard'

const base = (patch: Partial<AccountSnapshot> = {}): AccountSnapshot => ({
  cash: 10_000, positions: {}, dayStartEquity: 10_000, peakEquity: 10_000,
  tradesToday: 0, killSwitch: false, haltedReason: null, ...patch,
})

describe('sizePosition', () => {
  it('risks at most riskPerTradePct between entry and stop', () => {
    // 1% of 10k = $100 risk; stop 8% below $50 = $4/share → 25 shares, capped at 10% = 20 shares
    expect(sizePosition(10_000, 10_000, 50, DEFAULT_LIMITS)).toBe(20)
    // Wider cap: the risk budget binds instead
    expect(sizePosition(10_000, 10_000, 50, { ...DEFAULT_LIMITS, maxPositionPct: 0.5 })).toBe(25)
  })

  it('never spends more cash than available', () => {
    expect(sizePosition(10_000, 300, 50, DEFAULT_LIMITS)).toBe(6)
  })

  it('returns 0 for bad inputs', () => {
    expect(sizePosition(10_000, 10_000, 0, DEFAULT_LIMITS)).toBe(0)
  })
})

describe('checkOrder', () => {
  const prices = { AAA: 50 }

  it('allows a sized buy within every limit', () => {
    expect(checkOrder(base(), { side: 'BUY', ticker: 'AAA', shares: 20, price: 50, reason: 'rule' }, prices, DEFAULT_LIMITS).allowed).toBe(true)
  })

  it('blocks buys over the position cap', () => {
    const r = checkOrder(base(), { side: 'BUY', ticker: 'AAA', shares: 40, price: 50, reason: 'rule' }, prices, DEFAULT_LIMITS)
    expect(r.allowed).toBe(false)
    expect(r.reasons.join(' ')).toMatch(/of equity/)
  })

  it('blocks buys when the kill switch is on', () => {
    expect(checkOrder(base({ killSwitch: true }), { side: 'BUY', ticker: 'AAA', shares: 1, price: 50, reason: 'rule' }, prices, DEFAULT_LIMITS).allowed).toBe(false)
  })

  it('still allows stop-loss exits when the kill switch is on, but not rule exits', () => {
    const acct = base({ killSwitch: true, positions: { AAA: { ticker: 'AAA', shares: 10, avgPrice: 50, stopPrice: 46, openedAt: '' } } })
    expect(checkOrder(acct, { side: 'SELL', ticker: 'AAA', shares: 10, price: 45, reason: 'stop' }, prices, DEFAULT_LIMITS).allowed).toBe(true)
    expect(checkOrder(acct, { side: 'SELL', ticker: 'AAA', shares: 10, price: 45, reason: 'rule' }, prices, DEFAULT_LIMITS).allowed).toBe(false)
  })

  it('blocks new buys after the daily loss limit', () => {
    const acct = base({ cash: 9_700 })
    expect(checkOrder(acct, { side: 'BUY', ticker: 'AAA', shares: 1, price: 50, reason: 'rule' }, prices, DEFAULT_LIMITS).allowed).toBe(false)
  })

  it('blocks buys after the drawdown halt and after too many trades', () => {
    expect(checkOrder(base({ haltedReason: 'x' }), { side: 'BUY', ticker: 'AAA', shares: 1, price: 50, reason: 'rule' }, prices, DEFAULT_LIMITS).allowed).toBe(false)
    expect(checkOrder(base({ tradesToday: 4 }), { side: 'BUY', ticker: 'AAA', shares: 1, price: 50, reason: 'rule' }, prices, DEFAULT_LIMITS).allowed).toBe(false)
  })

  it('never sells more than is held (no shorting)', () => {
    expect(checkOrder(base(), { side: 'SELL', ticker: 'AAA', shares: 1, price: 50, reason: 'manual' }, prices, DEFAULT_LIMITS).allowed).toBe(false)
  })

  it('blocks a new position beyond the max open positions', () => {
    const positions = Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map(t => [t, { ticker: t, shares: 1, avgPrice: 1, stopPrice: 0.9, openedAt: '' }]))
    expect(checkOrder(base({ positions }), { side: 'BUY', ticker: 'AAA', shares: 1, price: 50, reason: 'rule' }, prices, DEFAULT_LIMITS).allowed).toBe(false)
  })
})

describe('accountHalts and triggeredStops', () => {
  it('reports drawdown from peak', () => {
    expect(accountHalts(base({ peakEquity: 12_000 }), 10_000, DEFAULT_LIMITS).join(' ')).toMatch(/Drawdown/)
  })

  it('finds positions at or below their stop', () => {
    const acct = base({ positions: { AAA: { ticker: 'AAA', shares: 1, avgPrice: 50, stopPrice: 46, openedAt: '' } } })
    expect(triggeredStops(acct, { AAA: 46 })).toHaveLength(1)
    expect(triggeredStops(acct, { AAA: 47 })).toHaveLength(0)
  })
})

describe('limitsFromEnv', () => {
  it('reads valid values and ignores out-of-range ones', () => {
    const env: Record<string, string> = { RISK_MAX_POSITION_PCT: '0.2', RISK_STOP_LOSS_PCT: '5' }
    const limits = limitsFromEnv(k => env[k])
    expect(limits.maxPositionPct).toBe(0.2)
    expect(limits.stopLossPct).toBe(DEFAULT_LIMITS.stopLossPct)
  })
})
