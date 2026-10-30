import { Test, TestingModule } from '@nestjs/testing'
import { RiskService, RiskDashboard } from '../risk.service'
import { PrismaService } from '../../prisma/prisma.service'

// ── module setup ──────────────────────────────────────────────────────────────

describe('RiskService', () => {
  let service: RiskService
  let prisma: {
    portfolioHolding: { findMany: jest.Mock }
    priceHistory: { findMany: jest.Mock }
    backtestRun: { findFirst: jest.Mock }
  }

  beforeEach(async () => {
    prisma = {
      portfolioHolding: { findMany: jest.fn() },
      priceHistory: { findMany: jest.fn() },
      backtestRun: { findFirst: jest.fn().mockResolvedValue(null) },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RiskService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<RiskService>(RiskService)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  // ── getRiskDashboard ────────────────────────────────────────────────────────

  describe('getRiskDashboard()', () => {
    it('returns an empty dashboard when the portfolio has no holdings', async () => {
      prisma.portfolioHolding.findMany.mockResolvedValue([])

      const dashboard = await service.getRiskDashboard()

      expect(dashboard.riskScore).toBe(0)
      expect(dashboard.riskLevel).toBe('N/A')
      expect(dashboard.metrics.annualizedVolatility).toBe(0)
      expect(dashboard.metrics.maxDrawdown).toBe(0)
      expect(dashboard.sectorExposure).toEqual([])
      expect(dashboard.recommendations).toContain('Add portfolio holdings to enable risk analysis.')
    })

    it('returns an empty dashboard when price history provides fewer than 5 return data points', async () => {
      const holdings = [
        { ticker: 'AAPL', weight: 1.0, company: { sector: { name: 'Tech' } } },
      ]
      prisma.portfolioHolding.findMany.mockResolvedValue(holdings)
      // Only 3 price rows → 2 returns → fewer than 5
      prisma.priceHistory.findMany.mockResolvedValue([
        { ticker: 'AAPL', date: new Date('2024-01-01'), close: 100 },
        { ticker: 'AAPL', date: new Date('2024-01-02'), close: 101 },
        { ticker: 'AAPL', date: new Date('2024-01-03'), close: 102 },
      ])

      const dashboard = await service.getRiskDashboard()

      expect(dashboard.riskScore).toBe(0)
    })

    it('returns a dashboard with the correct shape for a populated portfolio', async () => {
      const holdings = [
        { ticker: 'AAPL', weight: 0.6, company: { sector: { name: 'Technology' } } },
        { ticker: 'MSFT', weight: 0.4, company: { sector: { name: 'Technology' } } },
      ]
      prisma.portfolioHolding.findMany.mockResolvedValue(holdings)

      // 12 price rows for each ticker → 11 returns each → enough for minLen ≥ 5
      const buildPrices = (ticker: string, base: number) =>
        Array.from({ length: 12 }, (_, i) => ({
          ticker,
          date: new Date(2024, 0, i + 1),
          close: base + i,
        }))

      prisma.priceHistory.findMany.mockResolvedValue([
        ...buildPrices('AAPL', 150),
        ...buildPrices('MSFT', 330),
      ])

      const dashboard = await service.getRiskDashboard()

      expect(dashboard).toHaveProperty('riskScore')
      expect(dashboard).toHaveProperty('riskLevel')
      expect(dashboard).toHaveProperty('metrics')
      expect(dashboard.metrics).toHaveProperty('var95')
      expect(dashboard.metrics).toHaveProperty('maxDrawdown')
      expect(dashboard.metrics).toHaveProperty('sharpe')
      expect(dashboard).toHaveProperty('concentration')
      expect(dashboard).toHaveProperty('sectorExposure')
      expect(dashboard).toHaveProperty('stressTests')
      expect(dashboard).toHaveProperty('recommendations')
    })
  })

  // ── calculatePositionSize ───────────────────────────────────────────────────

  describe('calculatePositionSize()', () => {
    it('returns 0 shares with a warning when stopLoss equals entryPrice', async () => {
      prisma.priceHistory.findMany.mockResolvedValue([])

      const result = await service.calculatePositionSize('AAPL', 100, 100, 10_000)

      expect(result.shares).toBe(0)
      expect(result.positionSize).toBe(0)
      expect(result.warnings).toEqual(
        expect.arrayContaining(['Stop loss must differ from entry']),
      )
    })

    it('returns correct share count for a valid position within the 10% cap', async () => {
      // riskPerShare = |100 - 95| = 5
      // riskAmount = 10000 * 0.02 = 200
      // shares = floor(200 / 5) = 40
      // positionSize = 40 * 100 = 4000 (40% of portfolio → exceeds 10% cap)
      // capped: finalShares = floor(10000 * 0.10 / 100) = 10
      prisma.priceHistory.findMany.mockResolvedValue([])

      const result = await service.calculatePositionSize('AAPL', 100, 95, 10_000)

      expect(result.shares).toBe(10)
      expect(result.positionSize).toBeCloseTo(1000)
      expect(result.warnings).toEqual(
        expect.arrayContaining([expect.stringContaining('capped at 10%')]),
      )
    })

    it('does not cap the position when it is within the 10% limit', async () => {
      // entryPrice=100, stopLoss=50 → riskPerShare=50
      // riskAmount = 50_000 * 0.02 = 1000
      // shares = floor(1000/50) = 20
      // positionSize = 20 * 100 = 2000 (4% of 50_000 — within cap)
      prisma.priceHistory.findMany.mockResolvedValue([])

      const result = await service.calculatePositionSize('AAPL', 100, 50, 50_000)

      expect(result.shares).toBe(20)
      expect(result.warnings.some(w => /capped/.test(w))).toBe(false)
    })

    it('returns a valid result object with all expected fields', async () => {
      prisma.priceHistory.findMany.mockResolvedValue([])

      const result = await service.calculatePositionSize('AAPL', 150, 140, 100_000)

      expect(result).toHaveProperty('shares')
      expect(result).toHaveProperty('positionSize')
      expect(result).toHaveProperty('portfolioPercent')
      expect(result).toHaveProperty('riskAmount')
      expect(result).toHaveProperty('method', 'fixed_fractional')
      expect(result).toHaveProperty('warnings')
    })

    it('computes half-Kelly from the latest backtest trades for the ticker', async () => {
      // 60% winners of +10%, 40% losers of -5% → Kelly = 0.6 - 0.4/2 = 0.4 → half = 0.2
      const trades = Array.from({ length: 20 }, (_, i) => ({ entryPrice: 100, shares: 10, pnl: i < 12 ? 100 : -50 }))
      prisma.backtestRun.findFirst.mockResolvedValue({ trades: JSON.stringify(trades), strategy: 'ma_cross' })

      const result = await service.calculatePositionSize('AAPL', 100, 95, 100_000)

      expect(result.kellyFraction).toBeCloseTo(0.2, 6)
    })

    it('returns kellyFraction 0 with a warning when there is no backtest track record', async () => {
      prisma.backtestRun.findFirst.mockResolvedValue(null)

      const result = await service.calculatePositionSize('AAPL', 100, 95, 100_000)

      expect(result.kellyFraction).toBe(0)
      expect(result.warnings.join(' ')).toMatch(/backtest/)
    })
  })

  // ── private: computeRiskMetrics ─────────────────────────────────────────────

  describe('computeRiskMetrics() (private)', () => {
    const svc = () => service as any

    it('returns var95 as a negative number for a typical daily-return series', () => {
      // Simulate 60 daily returns with occasional losses
      const returns = Array.from({ length: 60 }, (_, i) =>
        i % 5 === 0 ? -0.02 : 0.005,
      )

      const metrics = svc().computeRiskMetrics(returns)

      expect(metrics.var95).toBeLessThan(0)
    })

    it('returns maxDrawdown >= 0', () => {
      const returns = [0.01, -0.03, 0.02, -0.01, 0.005, -0.02, 0.01]

      const metrics = svc().computeRiskMetrics(returns)

      expect(metrics.maxDrawdown).toBeGreaterThanOrEqual(0)
    })

    it('computes annualizedVolatility above 0 for a volatile series', () => {
      const returns = [0.03, -0.04, 0.02, -0.05, 0.03, -0.02, 0.04, -0.03, 0.01, -0.04]

      const metrics = svc().computeRiskMetrics(returns)

      expect(metrics.annualizedVolatility).toBeGreaterThan(0)
    })

    it('returns all expected metric keys', () => {
      const returns = Array.from({ length: 30 }, (_, i) => (i % 3 === 0 ? -0.01 : 0.005))

      const metrics = svc().computeRiskMetrics(returns)

      expect(metrics).toHaveProperty('annualizedVolatility')
      expect(metrics).toHaveProperty('var95')
      expect(metrics).toHaveProperty('var99')
      expect(metrics).toHaveProperty('cvar95')
      expect(metrics).toHaveProperty('maxDrawdown')
      expect(metrics).toHaveProperty('sharpe')
      expect(metrics).toHaveProperty('sortino')
      expect(metrics).toHaveProperty('dailyVolatility')
    })

    it('returns 0 for all metrics on a flat (zero-return) series', () => {
      const returns = Array(20).fill(0)

      const metrics = svc().computeRiskMetrics(returns)

      expect(metrics.maxDrawdown).toBe(0)
      expect(metrics.annualizedVolatility).toBe(0)
    })
  })

  // ── private: pearsonCorrelation ─────────────────────────────────────────────

  describe('pearsonCorrelation() (private)', () => {
    it('returns 1.0 for identical series', () => {
      const x = [1, 2, 3, 4, 5]

      const r = (service as any).pearsonCorrelation(x, x)

      expect(r).toBeCloseTo(1.0)
    })

    it('returns -1.0 for perfectly inverted series', () => {
      const x = [1, 2, 3, 4, 5]
      const y = [5, 4, 3, 2, 1]

      const r = (service as any).pearsonCorrelation(x, y)

      expect(r).toBeCloseTo(-1.0)
    })

    it('returns 0 for a constant series (no variance)', () => {
      const x = [2, 2, 2, 2, 2]
      const y = [1, 2, 3, 4, 5]

      const r = (service as any).pearsonCorrelation(x, y)

      expect(r).toBe(0)
    })
  })
})
