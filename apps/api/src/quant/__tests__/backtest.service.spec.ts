import { Test, TestingModule } from '@nestjs/testing'
import { BacktestService, BacktestResult } from '../backtest.service'
import { PrismaService } from '../../prisma/prisma.service'

// ── helpers ───────────────────────────────────────────────────────────────────

function makeDate(offsetDays: number, base = new Date('2023-01-01')): Date {
  return new Date(base.getTime() + offsetDays * 24 * 60 * 60 * 1000)
}

function makePriceSeries(count: number, startPrice = 100, step = 1) {
  return Array.from({ length: count }, (_, i) => ({
    date: makeDate(i),
    close: startPrice + i * step,
  }))
}

function makeTrade(pnl: number, holdDays = 5, entryPrice = 100) {
  const exitPrice = entryPrice + pnl / 10 // 10 shares implied
  return {
    entryDate: makeDate(0),
    exitDate: makeDate(holdDays),
    entryPrice,
    exitPrice,
    shares: 10,
    pnl,
    pnlPct: (exitPrice - entryPrice) / entryPrice,
    holdDays,
    status: 'closed' as const,
  }
}

// ── module setup ──────────────────────────────────────────────────────────────

describe('BacktestService', () => {
  let service: BacktestService
  let prisma: {
    priceHistory: { findMany: jest.Mock }
    backtestRun: { findMany: jest.Mock; create: jest.Mock }
    signal: { findMany: jest.Mock }
    technicalAnalysis: { findMany: jest.Mock }
    signalHistory: { upsert: jest.Mock }
  }

  beforeEach(async () => {
    prisma = {
      priceHistory: { findMany: jest.fn() },
      backtestRun: { findMany: jest.fn(), create: jest.fn().mockResolvedValue({}) },
      signal: { findMany: jest.fn() },
      technicalAnalysis: { findMany: jest.fn() },
      signalHistory: { upsert: jest.fn() },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BacktestService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<BacktestService>(BacktestService)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  // ── runBacktest — input validation ────────────────────────────────────────────

  describe('runBacktest() validation', () => {
    it('throws when initialCapital is zero', async () => {
      await expect(
        service.runBacktest({
          ticker: 'AAPL',
          startDate: makeDate(0),
          endDate: makeDate(365),
          strategy: 'ma_cross',
          initialCapital: 0,
        }),
      ).rejects.toThrow('initialCapital must be positive')
    })

    it('throws when initialCapital is negative', async () => {
      await expect(
        service.runBacktest({
          ticker: 'AAPL',
          startDate: makeDate(0),
          endDate: makeDate(365),
          strategy: 'ma_cross',
          initialCapital: -500,
        }),
      ).rejects.toThrow('initialCapital must be positive')
    })

    it('throws when there are fewer than 2 price data points', async () => {
      prisma.priceHistory.findMany.mockResolvedValue([
        { date: makeDate(0), close: 100 },
      ])

      await expect(
        service.runBacktest({
          ticker: 'AAPL',
          startDate: makeDate(0),
          endDate: makeDate(365),
          strategy: 'ma_cross',
          initialCapital: 10_000,
        }),
      ).rejects.toThrow('Insufficient price data')
    })

    it('throws for an unknown strategy', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(makePriceSeries(60))

      await expect(
        service.runBacktest({
          ticker: 'AAPL',
          startDate: makeDate(0),
          endDate: makeDate(365),
          strategy: 'unknown_strategy' as any,
          initialCapital: 10_000,
        }),
      ).rejects.toThrow('Unknown strategy')
    })
  })

  // ── runBacktest — ma_cross strategy ──────────────────────────────────────────

  describe('runBacktest() with ma_cross strategy', () => {
    it('returns a BacktestResult with all expected fields', async () => {
      // Need at least 2 prices; MA cross returns no trades (< 50), metrics still computed
      prisma.priceHistory.findMany.mockResolvedValue(makePriceSeries(30))

      const result = await service.runBacktest({
        ticker: 'AAPL',
        startDate: makeDate(0),
        endDate: makeDate(30),
        strategy: 'ma_cross',
        initialCapital: 10_000,
      })

      expect(result).toHaveProperty('strategy', 'ma_cross')
      expect(result).toHaveProperty('ticker', 'AAPL')
      expect(result).toHaveProperty('initialCapital', 10_000)
      expect(result).toHaveProperty('finalCapital')
      expect(result).toHaveProperty('totalReturn')
      expect(result).toHaveProperty('cagr')
      expect(result).toHaveProperty('sharpeRatio')
      expect(result).toHaveProperty('maxDrawdown')
      expect(result).toHaveProperty('winRate')
      expect(result).toHaveProperty('profitFactor')
      expect(result).toHaveProperty('totalTrades')
      expect(result).toHaveProperty('trades')
      expect(Array.isArray(result.trades)).toBe(true)
    })

    it('produces zero P&L when the MA cross has insufficient data (< 50 prices)', async () => {
      // With only 30 prices, MA cross returns [] trades → finalCapital = initialCapital
      prisma.priceHistory.findMany.mockResolvedValue(makePriceSeries(30))

      const result = await service.runBacktest({
        ticker: 'AAPL',
        startDate: makeDate(0),
        endDate: makeDate(30),
        strategy: 'ma_cross',
        initialCapital: 10_000,
      })

      expect(result.totalTrades).toBe(0)
      expect(result.finalCapital).toBeCloseTo(10_000)
      expect(result.totalReturn).toBeCloseTo(0)
    })

    it('persists the result via backtestRun.create', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(makePriceSeries(30))

      await service.runBacktest({
        ticker: 'AAPL',
        startDate: makeDate(0),
        endDate: makeDate(30),
        strategy: 'ma_cross',
        initialCapital: 10_000,
      })

      expect(prisma.backtestRun.create).toHaveBeenCalledTimes(1)
    })
  })

  // ── runBacktest — honesty features ─────────────────────────────────────────

  describe('runBacktest() comparisons and assumptions', () => {
    it('compares against buy-and-hold of the same ticker and SPY', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(makePriceSeries(120))

      const result = await service.runBacktest({
        ticker: 'AAPL', startDate: makeDate(0), endDate: makeDate(120), strategy: 'ma_cross', initialCapital: 10_000,
      })

      expect(result.benchmarks.map(b => b.ticker)).toEqual(['AAPL', 'SPY'])
      // Steadily rising prices: buy-and-hold must make money
      expect(result.benchmarks[0].totalReturn).toBeGreaterThan(0)
    })

    it('warns when no SPY history is stored', async () => {
      prisma.priceHistory.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(where.ticker === 'SPY' ? [] : makePriceSeries(60)))

      const result = await service.runBacktest({
        ticker: 'AAPL', startDate: makeDate(0), endDate: makeDate(60), strategy: 'rsi_reversion', initialCapital: 10_000,
      })

      expect(result.benchmarks.map(b => b.ticker)).toEqual(['AAPL'])
      expect(result.warnings.join(' ')).toMatch(/No SPY price history/)
    })

    it('applies non-zero default trading costs', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(makePriceSeries(30))

      const result = await service.runBacktest({
        ticker: 'AAPL', startDate: makeDate(0), endDate: makeDate(30), strategy: 'buy_and_hold', initialCapital: 10_000,
      })

      expect(result.assumptions.slippage).toBeGreaterThan(0)
      expect(result.assumptions.fills).toBe('next bar open')
    })

    it('marks buy-and-hold to market daily so the equity curve has one point per bar', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(makePriceSeries(30))

      const result = await service.runBacktest({
        ticker: 'AAPL', startDate: makeDate(0), endDate: makeDate(30), strategy: 'buy_and_hold', initialCapital: 10_000,
      })

      expect(result.equityCurve).toHaveLength(30)
      expect(result.totalTrades).toBe(1)
    })

    it('drops duplicate rows for the same trading day', async () => {
      const series = makePriceSeries(10)
      const dup = { ...series[5], date: new Date(series[5].date.getTime() + 4 * 3600_000) }
      prisma.priceHistory.findMany.mockResolvedValue([...series, dup].sort((a, b) => a.date.getTime() - b.date.getTime()))

      const result = await service.runBacktest({
        ticker: 'AAPL', startDate: makeDate(0), endDate: makeDate(10), strategy: 'buy_and_hold', initialCapital: 10_000,
      })

      expect(result.equityCurve).toHaveLength(10)
    })

    it('warns when fewer than 5 years are tested', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(makePriceSeries(30))

      const result = await service.runBacktest({
        ticker: 'AAPL', startDate: makeDate(0), endDate: makeDate(30), strategy: 'buy_and_hold', initialCapital: 10_000,
      })

      expect(result.warnings.join(' ')).toMatch(/Less than 5 years/)
    })
  })

  // ── private: computeMetrics (legacy curve built from trades) ─────────────────

  describe('computeMetrics() (private)', () => {
    const svc = () => service as any
    const start = makeDate(0)
    const end = makeDate(365)

    it('returns zero P&L metrics when there are no trades', () => {
      const result = svc().computeMetrics([], 10_000, start, end, 'ma_cross', 'AAPL')
      expect(result.totalTrades).toBe(0)
      expect(result.finalCapital).toBeCloseTo(10_000)
      expect(result.totalReturn).toBeCloseTo(0)
    })

    it('calculates totalReturn as percentage gain on initialCapital', () => {
      const result = svc().computeMetrics([makeTrade(1_000), makeTrade(500)], 10_000, start, end, 'ma_cross', 'AAPL')
      expect(result.totalReturn).toBeCloseTo(15)
      expect(result.finalCapital).toBeCloseTo(11_500)
    })

    it('counts winning and losing trades and profit factor', () => {
      const result = svc().computeMetrics([makeTrade(300), makeTrade(-100), makeTrade(-50)], 10_000, start, end, 'ma_cross', 'AAPL')
      expect(result.winningTrades).toBe(1)
      expect(result.losingTrades).toBe(2)
      expect(result.profitFactor).toBeCloseTo(2, 3)
    })

    it('returns profitFactor of 999 (Infinity sentinel) when there are no losing trades', () => {
      expect(svc().computeMetrics([makeTrade(100)], 10_000, start, end, 'ma_cross', 'AAPL').profitFactor).toBe(999)
    })

    it('computes CAGR correctly for a 1-year period with 20% gain', () => {
      const result = svc().computeMetrics([makeTrade(2_000, 365)], 10_000, start, makeDate(365.25), 'ma_cross', 'AAPL')
      expect(result.cagr).toBeCloseTo(20, 0)
    })

    it('computes max drawdown from the equity curve', () => {
      // 10k → 11k → 9.9k → 10.4k: peak 11k, trough 9.9k = 10%
      const result = svc().computeMetrics([makeTrade(1_000), makeTrade(-1_100), makeTrade(500)], 10_000, start, end, 'ma_cross', 'AAPL')
      expect(result.maxDrawdown).toBeCloseTo(10, 1)
    })
  })

  // ── getBacktestResults ────────────────────────────────────────────────────────

  describe('getBacktestResults()', () => {
    it('returns an empty array when no runs are stored', async () => {
      prisma.backtestRun.findMany.mockResolvedValue([])

      const results = await service.getBacktestResults()

      expect(results).toEqual([])
    })

    it('maps prisma rows to StoredBacktestResult shape', async () => {
      const row = {
        id: 'run-1',
        strategy: 'ma_cross',
        ticker: 'AAPL',
        startDate: makeDate(0),
        endDate: makeDate(365),
        initialCapital: 10_000,
        finalCapital: 11_000,
        totalReturn: 10,
        cagr: 10,
        sharpeRatio: 1.2,
        maxDrawdown: 5,
        winRate: 60,
        profitFactor: 2.0,
        totalTrades: 5,
        winningTrades: 3,
        losingTrades: 2,
        avgHoldDays: 7,
        runAt: new Date(),
      }
      prisma.backtestRun.findMany.mockResolvedValue([row])

      const results = await service.getBacktestResults()

      expect(results).toHaveLength(1)
      expect(results[0]).toMatchObject({
        id: 'run-1',
        strategy: 'ma_cross',
        ticker: 'AAPL',
        totalReturn: 10,
        sharpeRatio: 1.2,
      })
    })

    it('filters results by ticker when ticker option is provided', async () => {
      prisma.backtestRun.findMany.mockResolvedValue([])

      await service.getBacktestResults({ ticker: 'AAPL' })

      expect(prisma.backtestRun.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ ticker: 'AAPL' }) }),
      )
    })

    it('filters results by strategy when strategy option is provided', async () => {
      prisma.backtestRun.findMany.mockResolvedValue([])

      await service.getBacktestResults({ strategy: 'rsi_reversion' })

      expect(prisma.backtestRun.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ strategy: 'rsi_reversion' }) }),
      )
    })
  })
})
