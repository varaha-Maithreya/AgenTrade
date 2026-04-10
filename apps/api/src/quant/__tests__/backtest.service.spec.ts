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

  // ── private: computeMetrics ───────────────────────────────────────────────────

  describe('computeMetrics() (private)', () => {
    const svc = () => service as any
    const start = makeDate(0)
    const end = makeDate(365)

    it('returns zero P&L metrics when there are no trades', () => {
      const result: BacktestResult = svc().computeMetrics([], 10_000, start, end, 'ma_cross', 'AAPL')

      expect(result.totalTrades).toBe(0)
      expect(result.finalCapital).toBeCloseTo(10_000)
      expect(result.totalReturn).toBeCloseTo(0)
      expect(result.winRate).toBeCloseTo(0)
    })

    it('calculates totalReturn as percentage gain on initialCapital', () => {
      const trades = [makeTrade(500, 30)] // +$500 P&L on $10k capital

      const result: BacktestResult = svc().computeMetrics(trades, 10_000, start, end, 'ma_cross', 'AAPL')

      expect(result.totalReturn).toBeCloseTo(5.0) // 500/10000 * 100 = 5%
    })

    it('counts winning and losing trades correctly', () => {
      const trades = [makeTrade(200, 5), makeTrade(-150, 3), makeTrade(100, 7), makeTrade(-80, 2)]

      const result: BacktestResult = svc().computeMetrics(trades, 10_000, start, end, 'ma_cross', 'AAPL')

      expect(result.winningTrades).toBe(2)
      expect(result.losingTrades).toBe(2)
      expect(result.winRate).toBeCloseTo(50.0)
    })

    it('computes profitFactor as grossProfit / grossLoss', () => {
      const trades = [makeTrade(300, 5), makeTrade(-100, 3)]
      // grossProfit = 300, grossLoss = 100 → profitFactor = 3.0

      const result: BacktestResult = svc().computeMetrics(trades, 10_000, start, end, 'ma_cross', 'AAPL')

      expect(result.profitFactor).toBeCloseTo(3.0)
    })

    it('returns profitFactor of 999 (Infinity sentinel) when there are no losing trades', () => {
      const trades = [makeTrade(500, 5), makeTrade(200, 3)]

      const result: BacktestResult = svc().computeMetrics(trades, 10_000, start, end, 'ma_cross', 'AAPL')

      expect(result.profitFactor).toBe(999)
    })

    it('computes CAGR correctly for a 1-year period with 20% nominal gain', () => {
      // finalCapital = 12000, initialCapital = 10000 → CAGR ≈ 20%
      const pnl = 2000
      const trades = [makeTrade(pnl, 30, 100)]

      const result: BacktestResult = svc().computeMetrics(trades, 10_000, start, end, 'ma_cross', 'AAPL')

      // years ≈ 365 / 365.25 ≈ 0.9993, so CAGR ≈ 20.07%
      expect(result.cagr).toBeGreaterThan(19.5)
      expect(result.cagr).toBeLessThan(21.0)
    })

    it('computes avgHoldDays as the mean of all trade holding periods', () => {
      const trades = [makeTrade(100, 10), makeTrade(-50, 20), makeTrade(80, 30)]

      const result: BacktestResult = svc().computeMetrics(trades, 10_000, start, end, 'ma_cross', 'AAPL')

      expect(result.avgHoldDays).toBeCloseTo(20.0)
    })
  })

  // ── private: computeMaxDrawdown ───────────────────────────────────────────────

  describe('computeMaxDrawdown() (private)', () => {
    it('returns 0 when there are no trades', () => {
      const dd = (service as any).computeMaxDrawdown([], 10_000)

      expect(dd).toBe(0)
    })

    it('returns 0 when all trades are profitable', () => {
      const trades = [makeTrade(100, 5), makeTrade(200, 10)]

      const dd = (service as any).computeMaxDrawdown(trades, 10_000)

      expect(dd).toBe(0)
    })

    it('computes the correct maximum drawdown for a known equity curve', () => {
      // equity: 10000 → 11000 → 9000 → 10500  (peak=11000, trough=9000 → DD=18.18%)
      const trades = [
        { ...makeTrade(1000, 5), pnl: 1000 },   // 10000 → 11000
        { ...makeTrade(-2000, 3), pnl: -2000 },  // 11000 → 9000
        { ...makeTrade(1500, 7), pnl: 1500 },    // 9000 → 10500
      ]

      const dd = (service as any).computeMaxDrawdown(trades, 10_000)

      // maxDD = (11000 - 9000) / 11000 * 100 ≈ 18.18%
      expect(dd).toBeCloseTo(18.18, 1)
    })
  })

  // ── private: computeSharpeRatio ───────────────────────────────────────────────

  describe('computeSharpeRatio() (private)', () => {
    it('returns 0 when there are fewer than 2 trades', () => {
      const sharpe = (service as any).computeSharpeRatio([makeTrade(100, 5)], 10_000)

      expect(sharpe).toBe(0)
    })

    it('returns 0 when there are no trades', () => {
      const sharpe = (service as any).computeSharpeRatio([], 10_000)

      expect(sharpe).toBe(0)
    })

    it('returns a positive Sharpe for consistently profitable short-hold trades', () => {
      const trades = Array.from({ length: 10 }, (_, i) => makeTrade(100 + i * 10, 5))

      const sharpe = (service as any).computeSharpeRatio(trades, 10_000)

      // Mean return >> 0, std close to 0 relative to mean → sharpe > 0
      expect(sharpe).toBeGreaterThan(0)
    })

    it('returns a negative Sharpe for consistently losing trades', () => {
      const trades = Array.from({ length: 10 }, (_, i) => makeTrade(-100 - i * 10, 5))

      const sharpe = (service as any).computeSharpeRatio(trades, 10_000)

      expect(sharpe).toBeLessThan(0)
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
