import { Test, TestingModule } from '@nestjs/testing'
import { TechnicalService } from '../technical.service'
import { PrismaService } from '../../prisma/prisma.service'

// ── helpers ───────────────────────────────────────────────────────────────────

function makePriceRow(close: number, i: number) {
  return {
    id: String(i),
    ticker: 'AAPL',
    companyId: 'company-1',
    interval: '1d',
    date: new Date(2024, 0, i + 1),
    open: close - 0.5,
    high: close + 1,
    low: close - 1,
    close,
    volume: 1_000_000,
  }
}

function makePriceHistory(count: number, baseClose = 100): ReturnType<typeof makePriceRow>[] {
  return Array.from({ length: count }, (_, i) => makePriceRow(baseClose + i * 0.5, i))
}

// ── module setup ──────────────────────────────────────────────────────────────

describe('TechnicalService', () => {
  let service: TechnicalService
  let prisma: {
    priceHistory: { findMany: jest.Mock }
    technicalAnalysis: { upsert: jest.Mock; findFirst: jest.Mock }
    company: { findMany: jest.Mock }
  }

  beforeEach(async () => {
    prisma = {
      priceHistory: { findMany: jest.fn() },
      technicalAnalysis: { upsert: jest.fn().mockResolvedValue({}), findFirst: jest.fn() },
      company: { findMany: jest.fn() },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TechnicalService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<TechnicalService>(TechnicalService)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  // ── private math helpers (accessed via any) ─────────────────────────────────

  describe('rsi()', () => {
    it('returns 100 when all price changes are gains (no losses)', () => {
      // 15 consecutive up-ticks, period=14
      const closes = Array.from({ length: 15 }, (_, i) => 100 + i)

      const result = (service as any).rsi(closes, 14)

      expect(result).toBe(100)
    })

    it('returns 0 when all price changes are losses (no gains)', () => {
      // 15 consecutive down-ticks, period=14
      const closes = Array.from({ length: 15 }, (_, i) => 114 - i)

      const result = (service as any).rsi(closes, 14)

      expect(result).toBe(0)
    })

    it('returns 50 when there is insufficient price history', () => {
      const closes = [100, 101, 102] // fewer than period + 1

      const result = (service as any).rsi(closes, 14)

      expect(result).toBe(50)
    })

    it('returns a value in [0, 100] for a mixed price series', () => {
      const closes = [100, 102, 101, 103, 99, 105, 104, 106, 103, 108, 107, 109, 106, 110, 105]

      const result = (service as any).rsi(closes, 14)

      expect(result).toBeGreaterThanOrEqual(0)
      expect(result).toBeLessThanOrEqual(100)
    })
  })

  describe('sma()', () => {
    it('computes the simple average of the last N values', () => {
      const values = [10, 20, 30, 40, 50]

      const result = (service as any).sma(values, 3)

      // last 3 = [30, 40, 50] → avg = 40
      expect(result).toBeCloseTo(40)
    })

    it('returns the last element when values.length < period', () => {
      const values = [42]

      const result = (service as any).sma(values, 5)

      expect(result).toBe(42)
    })
  })

  describe('ema()', () => {
    it('returns 0 for an empty values array', () => {
      expect((service as any).ema([], 12)).toBe(0)
    })

    it('returns the single value when array length is 1', () => {
      expect((service as any).ema([55], 12)).toBe(55)
    })

    it('returns the constant for a flat series', () => {
      const flat = Array(20).fill(100)

      const result = (service as any).ema(flat, 12)

      expect(result).toBeCloseTo(100)
    })

    it('produces a value between first and last element for a rising series', () => {
      const rising = Array.from({ length: 20 }, (_, i) => 100 + i)

      const result = (service as any).ema(rising, 12)

      expect(result).toBeGreaterThan(rising[0])
      expect(result).toBeLessThanOrEqual(rising[rising.length - 1])
    })
  })

  describe('bollingerBands()', () => {
    it('returns upper > middle > lower for a price series with variance', () => {
      const closes = [100, 102, 98, 105, 95, 103, 97, 108, 92, 110, 96, 104, 99, 106, 93, 107, 101, 109, 94, 111]

      const bands = (service as any).bollingerBands(closes, 20)

      expect(bands.upper).toBeGreaterThan(bands.middle)
      expect(bands.middle).toBeGreaterThan(bands.lower)
    })

    it('returns upper = middle = lower for a perfectly flat price series', () => {
      const flat = Array(20).fill(100)

      const bands = (service as any).bollingerBands(flat, 20)

      expect(bands.upper).toBeCloseTo(100)
      expect(bands.middle).toBeCloseTo(100)
      expect(bands.lower).toBeCloseTo(100)
    })
  })

  // ── getLatestAnalysis ────────────────────────────────────────────────────────

  describe('getLatestAnalysis()', () => {
    it('returns the most recent analysis row from prisma', async () => {
      const mockRow = { ticker: 'AAPL', rsi14: 55.5, technicalScore: 72 }
      prisma.technicalAnalysis.findFirst.mockResolvedValue(mockRow)

      const result = await service.getLatestAnalysis('AAPL')

      expect(result).toEqual(mockRow)
      expect(prisma.technicalAnalysis.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { ticker: 'AAPL' } }),
      )
    })

    it('returns null when no analysis exists for the ticker', async () => {
      prisma.technicalAnalysis.findFirst.mockResolvedValue(null)

      const result = await service.getLatestAnalysis('UNKNOWN')

      expect(result).toBeNull()
    })
  })

  // ── analyzeCompany ────────────────────────────────────────────────────────────

  describe('analyzeCompany()', () => {
    it('skips computation and does not call upsert when there are fewer than 20 price rows', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(makePriceHistory(15).reverse())

      await service.analyzeCompany('company-1', 'AAPL')

      expect(prisma.technicalAnalysis.upsert).not.toHaveBeenCalled()
    })

    it('calls technicalAnalysis.upsert when sufficient price history exists (>= 20 rows)', async () => {
      // Service fetches in desc order then reverses — give it rows in desc order
      prisma.priceHistory.findMany.mockResolvedValue(
        makePriceHistory(30).reverse(),
      )
      prisma.technicalAnalysis.upsert.mockResolvedValue({})

      await service.analyzeCompany('company-1', 'AAPL')

      expect(prisma.technicalAnalysis.upsert).toHaveBeenCalledTimes(1)
    })

    it('upsert payload includes required technical fields', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(
        makePriceHistory(30).reverse(),
      )
      prisma.technicalAnalysis.upsert.mockResolvedValue({})

      await service.analyzeCompany('company-1', 'AAPL')

      const call = prisma.technicalAnalysis.upsert.mock.calls[0][0]
      expect(call.create).toHaveProperty('rsi14')
      expect(call.create).toHaveProperty('macd')
      expect(call.create).toHaveProperty('sma20')
      expect(call.create).toHaveProperty('technicalScore')
      expect(call.create).toHaveProperty('technicalLabel')
    })

    it('technicalScore is clamped to [0, 100]', async () => {
      prisma.priceHistory.findMany.mockResolvedValue(
        makePriceHistory(30).reverse(),
      )
      prisma.technicalAnalysis.upsert.mockResolvedValue({})

      await service.analyzeCompany('company-1', 'AAPL')

      const { technicalScore } = prisma.technicalAnalysis.upsert.mock.calls[0][0].create
      expect(technicalScore).toBeGreaterThanOrEqual(0)
      expect(technicalScore).toBeLessThanOrEqual(100)
    })
  })

  // ── computeTechnicalScore (private) ──────────────────────────────────────────

  describe('computeTechnicalScore()', () => {
    const baseInputs = {
      rsi14: 50,
      macdHist: 0,
      sma20: 100,
      currentPrice: 100,
      sma50: null,
      volumeRatio: 1,
      candleSentiment: 'neutral',
    }

    it('starts at 45 (neutral) for perfectly neutral inputs (because currentPrice equals sma20, which is not strictly greater)', () => {
      const score = (service as any).computeTechnicalScore(baseInputs)

      expect(score).toBe(45)
    })

    it('adds 20 points when RSI is oversold (< 30)', () => {
      const score = (service as any).computeTechnicalScore({ ...baseInputs, rsi14: 25 })

      expect(score).toBe(65) // 45 + 20
    })

    it('subtracts 20 points when RSI is overbought (> 70)', () => {
      const score = (service as any).computeTechnicalScore({ ...baseInputs, rsi14: 75 })

      expect(score).toBe(25) // 45 - 20
    })

    it('adds points for bullish candle sentiment', () => {
      const score = (service as any).computeTechnicalScore({ ...baseInputs, candleSentiment: 'bullish' })

      expect(score).toBeGreaterThan(50)
    })

    it('subtracts points for bearish candle sentiment', () => {
      const score = (service as any).computeTechnicalScore({ ...baseInputs, candleSentiment: 'bearish' })

      expect(score).toBeLessThan(50)
    })

    it('never exceeds 100', () => {
      const score = (service as any).computeTechnicalScore({
        rsi14: 25,
        macdHist: 1.0,
        sma20: 100,
        currentPrice: 110,
        sma50: 95,
        volumeRatio: 3.0,
        candleSentiment: 'bullish',
      })

      expect(score).toBeLessThanOrEqual(100)
    })

    it('never falls below 0', () => {
      const score = (service as any).computeTechnicalScore({
        rsi14: 75,
        macdHist: -1.0,
        sma20: 100,
        currentPrice: 90,
        sma50: 105,
        volumeRatio: 0.3,
        candleSentiment: 'bearish',
      })

      expect(score).toBeGreaterThanOrEqual(0)
    })
  })
})
