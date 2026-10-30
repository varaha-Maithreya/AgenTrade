import { BUCKET_TEMPLATES, Bucket, analyzePlan, normalizeBuckets, planWeights, validateBuckets } from '../buckets.logic'

const plan: Bucket[] = [
  { id: 'core', name: 'Core index', role: 'core', targetPct: 60, tickers: [{ ticker: 'VTI', weight: 1 }] },
  { id: 'growth', name: 'Growth leaders', role: 'growth', targetPct: 30, maxSinglePct: 10, tickers: [{ ticker: 'NOW', weight: 1 }, { ticker: 'AVGO', weight: 1 }] },
  { id: 'cash', name: 'Cash', role: 'cash', targetPct: 10, tickers: [] },
]

describe('templates', () => {
  it('every template is valid and adds up to 100%', () => {
    for (const t of BUCKET_TEMPLATES) expect(validateBuckets(t.buckets)).toEqual([])
  })
})

describe('validateBuckets', () => {
  it('rejects targets that do not add to 100', () => {
    expect(validateBuckets([{ ...plan[0], targetPct: 50 }]).join(' ')).toMatch(/100%/)
  })

  it('rejects a ticker in two buckets and bad tickers', () => {
    const dup = [plan[0], { ...plan[1], tickers: [{ ticker: 'VTI', weight: 1 }] }, plan[2]]
    expect(validateBuckets(dup).join(' ')).toMatch(/more than one bucket/)
    expect(validateBuckets([{ ...plan[0], targetPct: 100, tickers: [{ ticker: 'not a ticker!', weight: 1 }] }]).join(' ')).toMatch(/not a valid ticker/)
  })
})

describe('normalizeBuckets', () => {
  it('upper-cases and merges duplicate tickers', () => {
    const [b] = normalizeBuckets([{ ...plan[0], tickers: [{ ticker: 'vti', weight: 1 }, { ticker: 'VTI', weight: 2 }] }])
    expect(b.tickers).toEqual([{ ticker: 'VTI', weight: 3 }])
  })
})

describe('planWeights', () => {
  it('spreads each bucket target over its tickers and maps cash to CASH', () => {
    const w = planWeights(plan)
    expect(w.VTI).toBeCloseTo(0.6)
    expect(w.NOW).toBeCloseTo(0.15)
    expect(w.AVGO).toBeCloseTo(0.15)
    expect(w.CASH).toBeCloseTo(0.1)
  })
})

describe('analyzePlan', () => {
  // Concentrated portfolio similar to a real one: no index fund yet
  const holdings = [
    { ticker: 'NOW', value: 15_700 },
    { ticker: 'AVGO', value: 13_600 },
    { ticker: 'MP', value: 8_500 },
  ]

  it('measures each bucket against its target', () => {
    const a = analyzePlan(plan, holdings, { cash: 0 })
    const core = a.buckets.find(b => b.id === 'core')!
    expect(a.totalValue).toBe(37_800)
    expect(core.actualPct).toBe(0)
    expect(core.gap).toBeCloseTo(37_800 * 0.6)
  })

  it('flags single stocks above their limit and holdings outside any bucket', () => {
    const a = analyzePlan(plan, holdings)
    const text = a.warnings.join(' ')
    expect(text).toMatch(/NOW is 41\.5% of the plan/)
    expect(text).toMatch(/MP is not in any bucket/)
    expect(a.unassigned.map(u => u.ticker)).toEqual(['MP'])
  })

  it('sends new money to the most underweight buckets', () => {
    const a = analyzePlan(plan, holdings, { newMoney: 2_000 })
    const core = a.newMoney!.allocations.find(x => x.bucketId === 'core')!
    expect(core.suggestedTicker).toBe('VTI')
    expect(core.amount).toBeGreaterThan(1_500)
    const total = a.newMoney!.allocations.reduce((s, x) => s + x.amount, 0)
    expect(total).toBeCloseTo(2_000, 0)
    expect(a.newMoney!.allocations.find(x => x.bucketId === 'growth')).toBeUndefined()
  })

  it('does not treat broad index funds as concentrated single stocks', () => {
    const a = analyzePlan(plan, [{ ticker: 'VTI', value: 90_000 }, { ticker: 'NOW', value: 5_000 }, { ticker: 'AVGO', value: 5_000 }])
    expect(a.warnings.join(' ')).not.toMatch(/VTI is/)
  })
})
