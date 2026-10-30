import {
  DailyBar, TickerData, barIndexAfter, buildCues, forwardReturns, ranks, runSignalLab, scoreToday, spearman,
} from '../signal-lab'

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r())

function dates(n: number): string[] {
  const out: string[] = []
  const d = new Date(Date.UTC(2012, 0, 2))
  while (out.length < n) {
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

/** Random walk where each earnings surprise adds a drift of surprise × `edge` per day for 40 days. */
function tickerWithDrift(ticker: string, seed: number, n: number, edge: number): TickerData {
  const r = rng(seed)
  const ds = dates(n)
  const bars: DailyBar[] = []
  const earnings: { date: string; surprisePct: number }[] = []
  let price = 50
  let drift = 0, driftLeft = 0
  for (let i = 0; i < n; i++) {
    if (i > 0 && i % 63 === 0) {
      const surprise = gauss(r) * 10
      earnings.push({ date: ds[i - 1], surprisePct: surprise }) // reported the evening before bar i
      drift = surprise * edge
      driftLeft = 40
    }
    const ret = 0.012 * gauss(r) + (driftLeft-- > 0 ? drift : 0)
    price *= Math.exp(ret)
    bars.push({ date: ds[i], open: price, high: price * 1.01, low: price * 0.99, close: price, volume: 1e6 * (1 + r()) })
  }
  // News with no relationship to returns
  const news = ds.filter(() => r() < 0.3).map(date => ({ date, sentiment: gauss(r) * 0.5, weight: 1 }))
  return { ticker, bars, earnings, news }
}

describe('signal lab helpers', () => {
  it('gives tied values their average rank', () => {
    expect(ranks([10, 20, 20, 5])).toEqual([2, 3.5, 3.5, 1])
  })

  it('computes rank correlation', () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1)
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1)
  })

  it('assigns an event to the first trading day after it', () => {
    const ds = ['2024-01-02', '2024-01-03', '2024-01-04']
    expect(barIndexAfter(ds, '2024-01-02')).toBe(1)
    expect(barIndexAfter(ds, '2023-12-30')).toBe(0)
    expect(barIndexAfter(ds, '2024-01-04')).toBe(-1)
  })

  it('computes forward returns net of the benchmark', () => {
    const bars = dates(3).map((date, i) => ({ date, open: 1, high: 1, low: 1, close: [100, 110, 121][i], volume: 1 }))
    const bench = new Map(bars.map((b, i) => [b.date, [100, 105, 110][i]]))
    const f = forwardReturns(bars, 1, bench)
    expect(f[0]).toBeCloseTo(0.10 - 0.05)
    expect(f[2]).toBeNull()
  })

  it('does not let a cue see events on its own day', () => {
    const ds = dates(80)
    const bars = ds.map(date => ({ date, open: 10, high: 10, low: 10, close: 10, volume: 1 }))
    const cues = buildCues({ ticker: 'X', bars, earnings: [{ date: ds[10], surprisePct: 20 }] })
    expect(cues.earnings_drift[10]).toBeNull()
    expect(cues.earnings_drift[11]).toBe(20)
    expect(cues.earnings_drift[70]).toBe(20)
    expect(cues.earnings_drift[71]).toBeNull()
  })

  it('counts distinct insiders, not filings', () => {
    const ds = dates(40)
    const bars = ds.map(date => ({ date, open: 10, high: 10, low: 10, close: 10, volume: 1 }))
    const cues = buildCues({
      ticker: 'X', bars, insiders: [
        { date: ds[5], insider: 'A', side: 'BUY' }, { date: ds[6], insider: 'A', side: 'BUY' },
        { date: ds[7], insider: 'B', side: 'BUY' }, { date: ds[7], insider: 'C', side: 'SELL' },
      ],
    })
    expect(cues.insider_cluster[10]).toBe(2 - 0.25)
    expect(cues.insider_cluster[35]).toBe(0)
  })
})

describe('runSignalLab', () => {
  const panel = Array.from({ length: 8 }, (_, k) => tickerWithDrift(`T${k}`, 100 + k, 2600, 0.0008))
  const report = runSignalLab(panel, null)

  it('promotes a cue that really predicted returns, in the right direction', () => {
    const drift = report.cues.find(c => c.key === 'earnings_drift')!
    expect(drift.verdict).toBe('promoted')
    expect(drift.direction).toBe(1)
    expect(report.promoted).toContain('earnings_drift')
  })

  it('does not promote news that was pure noise', () => {
    for (const key of ['sentiment_trend', 'news_attention'] as const) {
      expect(report.cues.find(c => c.key === key)!.verdict).not.toBe('promoted')
    }
  })

  it('reports cues with no data as insufficient, and says how many tests could pass by luck', () => {
    expect(report.cues.find(c => c.key === 'insider_cluster')!.verdict).toBe('insufficient_data')
    expect(report.tests).toBeGreaterThan(0)
    expect(report.expectedFalsePasses).toBeCloseTo(report.tests * 0.025, 1)
    expect(report.notes.join(' ')).toMatch(/benchmark/i)
  })

  it('splits by date so the held-out part is the most recent stretch', () => {
    const allDates = panel[0].bars.map(b => b.date)
    expect(report.splitDate! > allDates[Math.floor(allDates.length * 0.6)]).toBe(true)
    const h = report.cues.find(c => c.key === 'earnings_drift')!.horizons[0]
    expect(h.inSample!.observations).toBeGreaterThan(h.outOfSample!.observations)
  })

  it('scores today using only promoted cues', () => {
    const t = panel[0]
    const last = t.bars[t.bars.length - 1].date
    const withSurprise = { ...t, earnings: [...(t.earnings ?? []), { date: t.bars[t.bars.length - 2].date, surprisePct: 30 }] }
    const score = scoreToday(withSurprise, report)
    expect(score.asOf).toBe(last)
    expect(score.score).not.toBeNull()
    expect(score.score!).toBeGreaterThan(0)
    for (const r of score.readings) if (r.verdict !== 'promoted') expect(r.contribution).toBe(0)
  })

  it('says so when nothing is proven', () => {
    const noisy = Array.from({ length: 3 }, (_, k) => tickerWithDrift(`N${k}`, 900 + k, 1500, 0))
    const r = runSignalLab(noisy, null)
    const s = scoreToday(noisy[0], { ...r, cues: r.cues.map(c => ({ ...c, verdict: 'rejected' as const })) })
    expect(s.score).toBeNull()
    expect(s.stance).toBe('no_proven_cues')
  })
})
