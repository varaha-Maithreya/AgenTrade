import { scopePriceHistoryToDaily } from '../prisma.service'

const base = { dataPath: [], runInTransaction: false } as any

describe('scopePriceHistoryToDaily', () => {
  it('adds interval 1d to PriceHistory reads without an interval', () => {
    const out = scopePriceHistoryToDaily({ ...base, model: 'PriceHistory', action: 'findMany', args: { where: { ticker: 'AAPL' } } })
    expect(out.args.where).toEqual({ ticker: 'AAPL', interval: '1d' })
  })

  it('handles reads with no args at all', () => {
    const out = scopePriceHistoryToDaily({ ...base, model: 'PriceHistory', action: 'count', args: undefined })
    expect(out.args.where).toEqual({ interval: '1d' })
  })

  it('keeps an explicit interval, including intraday', () => {
    const out = scopePriceHistoryToDaily({ ...base, model: 'PriceHistory', action: 'findMany', args: { where: { ticker: 'AAPL', interval: '1m' } } })
    expect(out.args.where).toEqual({ ticker: 'AAPL', interval: '1m' })
  })

  it('leaves writes and other models untouched', () => {
    const write = { ...base, model: 'PriceHistory', action: 'createMany', args: { data: [] } }
    expect(scopePriceHistoryToDaily(write)).toBe(write)
    const other = { ...base, model: 'Signal', action: 'findMany', args: { where: {} } }
    expect(scopePriceHistoryToDaily(other)).toBe(other)
  })
})
