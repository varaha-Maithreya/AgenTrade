import { evaluateTrendRule, parseRiskVerdict, trendInputsFromBars, EntryRuleInputs } from '../decision-rules'

const good: EntryRuleInputs = {
  regime: 'BULL', volatility: 20, longRunVolatility: 22, close: 110, sma200: 100, volumeZ: 2.5, volumeRatio: 1.8,
}

describe('evaluateTrendRule', () => {
  it('buys when every entry condition holds', () => {
    expect(evaluateTrendRule(good, false).decision).toBe('BUY')
  })

  it.each([
    ['regime is not BULL', { regime: 'NEUTRAL' as const }],
    ['price is below trend', { close: 95 }],
    ['volatility is elevated', { volatility: 30 }],
    ['no volume confirmation', { volumeZ: 0.5, volumeRatio: 1.0 }],
    ['missing data', { sma200: null }],
  ])('holds when %s', (_label, patch) => {
    expect(evaluateTrendRule({ ...good, ...patch }, false).decision).toBe('HOLD')
  })

  it('sells a held position when the trend breaks', () => {
    expect(evaluateTrendRule({ ...good, close: 95 }, true).decision).toBe('SELL')
    expect(evaluateTrendRule({ ...good, regime: 'BEAR' }, true).decision).toBe('SELL')
  })

  it('keeps holding while the trend is intact, even without a volume spike', () => {
    expect(evaluateTrendRule({ ...good, volumeZ: 0, volumeRatio: 1 }, true).decision).toBe('HOLD')
  })

  it('always explains itself', () => {
    expect(evaluateTrendRule(good, false).reasons.length).toBeGreaterThan(2)
  })
})

describe('trendInputsFromBars', () => {
  it('computes the 200-day average and volume z-score', () => {
    const bars = Array.from({ length: 250 }, (_, i) => ({ close: 100 + (i % 2), volume: 1000 + (i % 2) * 10 }))
    bars[249] = { close: 120, volume: 5000 }
    const out = trendInputsFromBars(bars)
    expect(out.close).toBe(120)
    expect(out.sma200).toBeGreaterThan(100)
    expect(out.volumeZ!).toBeGreaterThan(2)
    expect(out.volumeRatio!).toBeGreaterThan(4)
  })

  it('returns nulls when there is not enough history', () => {
    const out = trendInputsFromBars([{ close: 1, volume: 1 }])
    expect(out.sma200).toBeNull()
    expect(out.volumeZ).toBeNull()
  })
})

describe('parseRiskVerdict', () => {
  it.each([
    'APPROVED',
    'Approved. The trade respects the 2% rule.',
    'I approve this trade.',
  ])('approves "%s"', text => expect(parseRiskVerdict(text)).toBe('APPROVED'))

  it.each([
    'NOT APPROVED',
    'This is not approved: it breaks the 2% rule.',
    'VETO',
    'I veto this, it would have been APPROVED with a smaller size.',
    'Disapproved.',
    'Unapproved',
    'Rejected',
    'I cannot approve this',
    '',
    'Maybe later',
  ])('vetoes "%s"', text => expect(parseRiskVerdict(text)).toBe('VETO'))
})
