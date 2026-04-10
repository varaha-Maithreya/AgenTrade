import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class FactorExposureService {
  private readonly logger = new Logger(FactorExposureService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * Analyze portfolio exposure to multiple factors:
   * Value, Momentum, Quality, Size, Volatility, Growth.
   *
   * Computes z-scores for each factor across the universe, then
   * returns portfolio-weighted factor exposures.
   */
  async analyzeFactorExposure(params: FactorExposureParams): Promise<FactorExposureResult> {
    const { tickers, weights } = params

    // Normalize weights
    const weightMap = this.normalizeWeights(tickers, weights)

    // Fetch all data in parallel
    const [fundamentals, priceHistories, technicals] = await Promise.all([
      this.fetchLatestFundamentals(tickers),
      this.fetchPriceHistories(tickers),
      this.fetchLatestTechnicals(tickers),
    ])

    // Compute factor scores per ticker
    const tickerFactors: Record<string, TickerFactorScores> = {}

    for (const ticker of tickers) {
      const fund = fundamentals[ticker]
      const prices = priceHistories[ticker] || []
      const tech = technicals[ticker]

      tickerFactors[ticker] = {
        value: this.computeValueScore(fund),
        momentum: this.computeMomentumScore(prices),
        quality: this.computeQualityScore(fund),
        size: this.computeSizeScore(fund),
        volatility: this.computeVolatilityScore(tech, prices),
        growth: this.computeGrowthScore(fund),
      }
    }

    // Compute z-scores across universe for each factor
    const factorNames: FactorName[] = ['value', 'momentum', 'quality', 'size', 'volatility', 'growth']
    const zScores: Record<string, Record<FactorName, number>> = {}

    for (const ticker of tickers) {
      zScores[ticker] = {} as Record<FactorName, number>
      for (const factor of factorNames) {
        const values = tickers.map(t => tickerFactors[t]?.[factor] ?? 0)
        zScores[ticker][factor] = this.computeZScore(tickerFactors[ticker]?.[factor] ?? 0, values)
      }
    }

    // Portfolio-weighted factor exposures
    const portfolioExposures: Record<FactorName, number> = {} as Record<FactorName, number>
    for (const factor of factorNames) {
      let weightedSum = 0
      for (const ticker of tickers) {
        weightedSum += (weightMap[ticker] || 0) * (zScores[ticker]?.[factor] ?? 0)
      }
      portfolioExposures[factor] = Number(weightedSum.toFixed(4))
    }

    // Factor tilts interpretation
    const tilts = this.interpretTilts(portfolioExposures)

    // Factor percentiles
    const percentiles: Record<string, Record<FactorName, number>> = {}
    for (const ticker of tickers) {
      percentiles[ticker] = {} as Record<FactorName, number>
      for (const factor of factorNames) {
        const values = tickers.map(t => tickerFactors[t]?.[factor] ?? 0).sort((a, b) => a - b)
        const rank = values.filter(v => v <= (tickerFactors[ticker]?.[factor] ?? 0)).length
        percentiles[ticker][factor] = Number(((rank / values.length) * 100).toFixed(1))
      }
    }

    return {
      portfolioExposures,
      perTicker: tickers.map(ticker => ({
        ticker,
        weight: weightMap[ticker] || 0,
        zScores: zScores[ticker] || { value: 0, momentum: 0, quality: 0, size: 0, volatility: 0, growth: 0 },
        percentiles: percentiles[ticker] || { value: 0, momentum: 0, quality: 0, size: 0, volatility: 0, growth: 0 },
      })),
      tilts,
    }
  }

  /**
   * Factor return attribution — decompose historical returns into factor contributions.
   */
  async factorAttribution(params: FactorAttributionParams): Promise<FactorAttributionResult> {
    const { tickers, startDate, endDate } = params

    const [fundamentals, priceHistories, technicals] = await Promise.all([
      this.fetchLatestFundamentals(tickers),
      this.fetchPriceHistories(tickers),
      this.fetchLatestTechnicals(tickers),
    ])

    // Compute factor exposures for each ticker
    const tickerFactors: Record<string, TickerFactorScores> = {}
    for (const ticker of tickers) {
      tickerFactors[ticker] = {
        value: this.computeValueScore(fundamentals[ticker]),
        momentum: this.computeMomentumScore(priceHistories[ticker] || []),
        quality: this.computeQualityScore(fundamentals[ticker]),
        size: this.computeSizeScore(fundamentals[ticker]),
        volatility: this.computeVolatilityScore(technicals[ticker], priceHistories[ticker] || []),
        growth: this.computeGrowthScore(fundamentals[ticker]),
      }
    }

    // Z-score normalize
    const factorNames: FactorName[] = ['value', 'momentum', 'quality', 'size', 'volatility', 'growth']
    const zScores: Record<string, Record<FactorName, number>> = {}
    for (const ticker of tickers) {
      zScores[ticker] = {} as Record<FactorName, number>
      for (const factor of factorNames) {
        const values = tickers.map(t => tickerFactors[t]?.[factor] ?? 0)
        zScores[ticker][factor] = this.computeZScore(tickerFactors[ticker]?.[factor] ?? 0, values)
      }
    }

    // Compute total returns for each ticker over the period
    const returns: Record<string, number> = {}
    for (const ticker of tickers) {
      const prices = priceHistories[ticker] || []
      if (prices.length >= 2) {
        returns[ticker] = (prices[prices.length - 1] - prices[0]) / prices[0]
      } else {
        returns[ticker] = 0
      }
    }

    // Simple factor attribution: regress returns on factor exposures
    // Using OLS: return_i = alpha + sum(beta_f * exposure_if) + epsilon
    const factorReturns = this.olsFactorAttribution(tickers, factorNames, zScores, returns)

    // Residual (alpha)
    const avgReturn = tickers.reduce((sum, t) => sum + (returns[t] || 0), 0) / tickers.length
    const explainedReturn = factorNames.reduce((sum, f) => sum + factorReturns[f], 0)
    const alpha = avgReturn - explainedReturn

    return {
      period: { start: startDate, end: endDate },
      factorContributions: factorReturns,
      alpha: Number(alpha.toFixed(6)),
      totalReturn: Number(avgReturn.toFixed(6)),
      explainedReturn: Number(explainedReturn.toFixed(6)),
      unexplainedReturn: Number(alpha.toFixed(6)),
      perTicker: tickers.map(ticker => ({
        ticker,
        totalReturn: Number((returns[ticker] || 0).toFixed(6)),
        factorContributions: factorNames.reduce((obj, f) => {
          obj[f] = Number((factorReturns[f] * (zScores[ticker]?.[f] ?? 0)).toFixed(6))
          return obj
        }, {} as Record<string, number>),
      })),
    }
  }

  /**
   * Style box analysis — classify stocks by size and value/growth.
   */
  async styleAnalysis(params: StyleAnalysisParams): Promise<StyleAnalysisResult> {
    const { tickers } = params

    const fundamentals = await this.fetchLatestFundamentals(tickers)
    const priceHistories = await this.fetchPriceHistories(tickers)

    const perTicker: StyleBoxEntry[] = []
    let largeCount = 0, midCount = 0, smallCount = 0
    let valueCount = 0, blendCount = 0, growthCount = 0

    for (const ticker of tickers) {
      const fund = fundamentals[ticker]
      const prices = priceHistories[ticker] || []

      // Size classification
      const marketCap = fund?.marketCap ? Number(fund.marketCap) : 0
      let sizeCategory: 'Large' | 'Mid' | 'Small'
      if (marketCap >= 10e9) {
        sizeCategory = 'Large'
        largeCount++
      } else if (marketCap >= 2e9) {
        sizeCategory = 'Mid'
        midCount++
      } else {
        sizeCategory = 'Small'
        smallCount++
      }

      // Value/Growth classification
      const peRatio = fund?.peRatio ? Number(fund.peRatio) : null
      const revenueGrowth = fund?.revenueGrowth ? Number(fund.revenueGrowth) : 0
      const pbRatio = fund?.pbRatio ? Number(fund.pbRatio) : null

      let valueScore = 0
      if (peRatio !== null) {
        // Lower P/E = more value
        valueScore += peRatio < 15 ? 1 : peRatio < 25 ? 0 : -1
      }
      if (pbRatio !== null) {
        // Lower P/B = more value
        valueScore += pbRatio < 1.5 ? 1 : pbRatio < 3 ? 0 : -1
      }
      // Higher revenue growth = more growth
      valueScore += revenueGrowth > 0.2 ? -1 : revenueGrowth > 0.1 ? 0 : 1

      let styleCategory: 'Value' | 'Blend' | 'Growth'
      if (valueScore >= 1) {
        styleCategory = 'Value'
        valueCount++
      } else if (valueScore <= -1) {
        styleCategory = 'Growth'
        growthCount++
      } else {
        styleCategory = 'Blend'
        blendCount++
      }

      perTicker.push({
        ticker,
        sizeCategory,
        styleCategory,
        marketCap,
        peRatio: peRatio ?? undefined,
        pbRatio: pbRatio ?? undefined,
        revenueGrowthYoy: Number(revenueGrowth.toFixed(4)),
      })
    }

    const total = tickers.length || 1

    return {
      perTicker,
      portfolioSummary: {
        size: {
          Large: Number(((largeCount / total) * 100).toFixed(1)),
          Mid: Number(((midCount / total) * 100).toFixed(1)),
          Small: Number(((smallCount / total) * 100).toFixed(1)),
        },
        style: {
          Value: Number(((valueCount / total) * 100).toFixed(1)),
          Blend: Number(((blendCount / total) * 100).toFixed(1)),
          Growth: Number(((growthCount / total) * 100).toFixed(1)),
        },
        dominantStyle: valueCount >= growthCount && valueCount >= blendCount
          ? 'Value'
          : growthCount >= valueCount && growthCount >= blendCount
            ? 'Growth'
            : 'Blend',
        dominantSize: largeCount >= midCount && largeCount >= smallCount
          ? 'Large'
          : midCount >= largeCount && midCount >= smallCount
            ? 'Mid'
            : 'Small',
      },
    }
  }

  // ── Private helpers ──

  private normalizeWeights(tickers: string[], weights?: Record<string, number>): Record<string, number> {
    if (weights && Object.keys(weights).length > 0) {
      const total = Object.values(weights).reduce((s, w) => s + w, 0)
      if (total > 0) {
        return Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, v / total]))
      }
    }
    // Equal weight
    const w = 1 / tickers.length
    return Object.fromEntries(tickers.map(t => [t, w]))
  }

  private async fetchLatestFundamentals(tickers: string[]): Promise<Record<string, any>> {
    const results = await this.prisma.fundamentalData.findMany({
      where: { ticker: { in: tickers } },
      orderBy: { fetchedAt: 'desc' },
    })
    const map: Record<string, any> = {}
    for (const r of results) {
      if (!map[r.ticker]) map[r.ticker] = r
    }
    return map
  }

  private async fetchPriceHistories(tickers: string[]): Promise<Record<string, number[]>> {
    const since = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) // 6 months for momentum
    const results = await this.prisma.priceHistory.findMany({
      where: { ticker: { in: tickers }, date: { gte: since } },
      orderBy: [{ ticker: 'asc' }, { date: 'asc' }],
    })
    const map: Record<string, number[]> = {}
    for (const r of results) {
      if (!map[r.ticker]) map[r.ticker] = []
      map[r.ticker].push(Number(r.close))
    }
    return map
  }

  private async fetchLatestTechnicals(tickers: string[]): Promise<Record<string, any>> {
    const results = await this.prisma.technicalAnalysis.findMany({
      where: { ticker: { in: tickers } },
      orderBy: { computedAt: 'desc' },
    })
    const map: Record<string, any> = {}
    for (const r of results) {
      if (!map[r.ticker]) map[r.ticker] = r
    }
    return map
  }

  private computeValueScore(fund: any): number {
    if (!fund) return 0
    const pe = fund.peRatio ? Number(fund.peRatio) : 15
    const pb = fund.pbRatio ? Number(fund.pbRatio) : 1.5
    // Lower ratios = higher value score (inverted)
    return (1 / (pe + 1) + 1 / (pb + 1)) / 2 * 10
  }

  private computeMomentumScore(prices: number[]): number {
    if (prices.length < 60) return 0
    const current = prices[prices.length - 1]
    const ret3m = prices.length >= 60 ? (current - prices[prices.length - 60]) / prices[prices.length - 60] : 0
    const ret6m = prices.length >= 120 ? (current - prices[prices.length - 120]) / prices[prices.length - 120] : 0
    return (ret3m * 0.4 + ret6m * 0.6) * 100
  }

  private computeQualityScore(fund: any): number {
    if (!fund) return 0
    const roe = fund.roe ? Number(fund.roe) : 0
    const margin = fund.profitMargin ? Number(fund.profitMargin) : 0
    const revGrowth = fund.revenueGrowth ? Number(fund.revenueGrowth) : 0
    return (roe * 0.4 + margin * 0.3 + revGrowth * 0.3) * 100
  }

  private computeSizeScore(fund: any): number {
    if (!fund?.marketCap) return 0
    return Math.log(Number(fund.marketCap) + 1)
  }

  private computeVolatilityScore(tech: any, prices: number[]): number {
    if (tech?.volatility20d) return -Number(tech.volatility20d) // inverted: lower vol = higher score
    if (prices.length >= 20) {
      const returns: number[] = []
      for (let i = 1; i < Math.min(21, prices.length); i++) {
        returns.push((prices[i] - prices[i - 1]) / prices[i - 1])
      }
      const mean = returns.reduce((a, b) => a + b, 0) / returns.length
      const vol = Math.sqrt(returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length)
      return -vol
    }
    return 0
  }

  private computeGrowthScore(fund: any): number {
    if (!fund) return 0
    const epsGrowth = fund.epsGrowth ? Number(fund.epsGrowth) : 0
    const revGrowth = fund.revenueGrowth ? Number(fund.revenueGrowth) : 0
    return (epsGrowth * 0.5 + revGrowth * 0.5) * 100
  }

  private computeZScore(value: number, values: number[]): number {
    if (values.length < 2) return 0
    const mean = values.reduce((a, b) => a + b, 0) / values.length
    const std = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length)
    if (std < 1e-10) return 0
    return (value - mean) / std
  }

  private interpretTilts(exposures: Record<FactorName, number>): string[] {
    const tilts: string[] = []
    const threshold = 0.3

    if (exposures.value > threshold) tilts.push('tilted toward value')
    else if (exposures.value < -threshold) tilts.push('tilted toward growth')

    if (exposures.momentum > threshold) tilts.push('tilted toward momentum')
    else if (exposures.momentum < -threshold) tilts.push('tilted toward contrarian')

    if (exposures.quality > threshold) tilts.push('tilted toward quality')
    else if (exposures.quality < -threshold) tilts.push('tilted toward low quality')

    if (exposures.size > threshold) tilts.push('tilted toward large cap')
    else if (exposures.size < -threshold) tilts.push('tilted toward small cap')

    if (exposures.volatility > threshold) tilts.push('tilted toward low volatility')
    else if (exposures.volatility < -threshold) tilts.push('tilted toward high volatility')

    if (exposures.growth > threshold) tilts.push('tilted toward growth')
    else if (exposures.growth < -threshold) tilts.push('tilted toward value')

    if (tilts.length === 0) tilts.push('neutral across all factors')

    return tilts
  }

  private olsFactorAttribution(
    tickers: string[],
    factorNames: FactorName[],
    zScores: Record<string, Record<FactorName, number>>,
    returns: Record<string, number>,
  ): Record<FactorName, number> {
    const n = tickers.length
    const k = factorNames.length

    if (n < k + 1) {
      return Object.fromEntries(factorNames.map(f => [f, 0])) as Record<FactorName, number>
    }

    // Build X matrix (n x k) and y vector (n)
    const X: number[][] = []
    const y: number[] = []
    for (const ticker of tickers) {
      X.push(factorNames.map(f => zScores[ticker]?.[f] ?? 0))
      y.push(returns[ticker] || 0)
    }

    // OLS: beta = (X'X)^(-1) X'y
    // X'X
    const XtX: number[][] = Array.from({ length: k }, () => Array(k).fill(0))
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) {
        for (let m = 0; m < n; m++) {
          XtX[i][j] += X[m][i] * X[m][j]
        }
      }
    }

    // X'y
    const Xty: number[] = Array(k).fill(0)
    for (let i = 0; i < k; i++) {
      for (let m = 0; m < n; m++) {
        Xty[i] += X[m][i] * y[m]
      }
    }

    // Invert XtX using Gauss-Jordan
    const inv = this.invertMatrix(XtX)
    if (!inv) {
      return Object.fromEntries(factorNames.map(f => [f, 0])) as Record<FactorName, number>
    }

    // beta = inv * Xty
    const beta: number[] = Array(k).fill(0)
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) {
        beta[i] += inv[i][j] * Xty[j]
      }
    }

    // Factor returns = beta (contribution per unit of z-score exposure)
    return Object.fromEntries(factorNames.map((f, i) => [f, Number(beta[i].toFixed(6))])) as Record<FactorName, number>
  }

  private invertMatrix(matrix: number[][]): number[][] | null {
    const n = matrix.length
    const aug = matrix.map((row, i) => {
      const identity = Array(n).fill(0)
      identity[i] = 1
      return [...row, ...identity]
    })

    for (let col = 0; col < n; col++) {
      // Find pivot
      let maxRow = col
      for (let row = col + 1; row < n; row++) {
        if (Math.abs(aug[row][col]) > Math.abs(aug[maxRow][col])) maxRow = row
      }
      [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]]

      if (Math.abs(aug[col][col]) < 1e-12) return null

      const pivot = aug[col][col]
      for (let j = 0; j < 2 * n; j++) aug[col][j] /= pivot

      for (let row = 0; row < n; row++) {
        if (row === col) continue
        const factor = aug[row][col]
        for (let j = 0; j < 2 * n; j++) aug[row][j] -= factor * aug[col][j]
      }
    }

    return aug.map(row => row.slice(n))
  }
}

// ── Types ──

type FactorName = 'value' | 'momentum' | 'quality' | 'size' | 'volatility' | 'growth'

interface TickerFactorScores {
  value: number
  momentum: number
  quality: number
  size: number
  volatility: number
  growth: number
}

interface FactorExposureParams {
  tickers: string[]
  weights?: Record<string, number>
}

export interface FactorExposureResult {
  portfolioExposures: Record<FactorName, number>
  perTicker: {
    ticker: string
    weight: number
    zScores: Record<FactorName, number>
    percentiles: Record<FactorName, number>
  }[]
  tilts: string[]
}

interface FactorAttributionParams {
  tickers: string[]
  startDate: Date
  endDate: Date
}

export interface FactorAttributionResult {
  period: { start: Date; end: Date }
  factorContributions: Record<FactorName, number>
  alpha: number
  totalReturn: number
  explainedReturn: number
  unexplainedReturn: number
  perTicker: {
    ticker: string
    totalReturn: number
    factorContributions: Record<string, number>
  }[]
}

interface StyleAnalysisParams {
  tickers: string[]
}

interface StyleBoxEntry {
  ticker: string
  sizeCategory: 'Large' | 'Mid' | 'Small'
  styleCategory: 'Value' | 'Blend' | 'Growth'
  marketCap: number
  peRatio?: number
  pbRatio?: number
  revenueGrowthYoy: number
}

export interface StyleAnalysisResult {
  perTicker: StyleBoxEntry[]
  portfolioSummary: {
    size: { Large: number; Mid: number; Small: number }
    style: { Value: number; Blend: number; Growth: number }
    dominantStyle: string
    dominantSize: string
  }
}
