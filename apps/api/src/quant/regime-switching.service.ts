import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class RegimeSwitchingService {
  private readonly logger = new Logger(RegimeSwitchingService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * HMM-like regime detection using k-means clustering on (return_mean, return_vol).
   *
   * Identifies 3 regimes: bull (high mean, low vol), bear (low/neg mean, high vol),
   * and neutral (mid return, mid vol).
   */
  async detectRegimes(params: RegimeDetectionParams): Promise<RegimeDetectionResult> {
    const { ticker, lookbackDays = 252 } = params

    const history = await this.prisma.priceHistory.findMany({
      where: { ticker, date: { gte: new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000) } },
      orderBy: { date: 'asc' },
    })

    if (history.length < 30) {
      return {
        ticker,
        regimes: [],
        currentRegime: 'unknown',
        transitionMatrix: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
        regimeStats: { bull: { days: 0, pct: 0, meanReturn: 0, volatility: 0 }, bear: { days: 0, pct: 0, meanReturn: 0, volatility: 0 }, neutral: { days: 0, pct: 0, meanReturn: 0, volatility: 0 } },
        confidence: 0,
        error: 'Insufficient data',
      }
    }

    const closes = history.map(h => Number(h.close))
    const dates = history.map(h => h.date)
    const dailyReturns: number[] = []
    for (let i = 1; i < closes.length; i++) {
      dailyReturns.push((closes[i] - closes[i - 1]) / closes[i - 1])
    }

    // Compute 20-day rolling mean and volatility for each day
    const windowSize = 20
    const features: number[][] = []
    for (let i = windowSize - 1; i < dailyReturns.length; i++) {
      const window = dailyReturns.slice(i - windowSize + 1, i + 1)
      const mean = window.reduce((a, b) => a + b, 0) / window.length
      const vol = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / window.length)
      features.push([mean * 252, vol * Math.sqrt(252)]) // annualized
    }

    if (features.length < 3) {
      return {
        ticker,
        regimes: [],
        currentRegime: 'unknown',
        transitionMatrix: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
        regimeStats: { bull: { days: 0, pct: 0, meanReturn: 0, volatility: 0 }, bear: { days: 0, pct: 0, meanReturn: 0, volatility: 0 }, neutral: { days: 0, pct: 0, meanReturn: 0, volatility: 0 } },
        confidence: 0,
        error: 'Insufficient features for clustering',
      }
    }

    // K-means clustering with 3 clusters
    const clusters = this.kMeans(features, 3, 20)

    // Label clusters: bull (high mean, low vol), bear (low mean, high vol), neutral
    const labeledClusters = this.labelClusters(clusters.centers)

    // Assign regime labels to each day
    const regimes: RegimeDay[] = []
    for (let i = 0; i < features.length; i++) {
      const clusterIdx = clusters.assignments[i]
      const label = labeledClusters[clusterIdx]
      const dateIdx = i + windowSize - 1
      regimes.push({
        date: dates[dateIdx] || new Date(),
        regime: label,
        returnMean: Number(features[i][0].toFixed(6)),
        returnVol: Number(features[i][1].toFixed(6)),
      })
    }

    // Compute transition matrix
    const transitionMatrix = this.computeTransitionMatrix(regimes.map(r => r.regime))

    // Regime statistics
    const regimeStats = this.computeRegimeStats(regimes, dailyReturns)

    // Current regime
    const currentRegime = regimes.length > 0 ? regimes[regimes.length - 1].regime : 'unknown'

    // Confidence based on cluster separation
    const confidence = this.computeClusterConfidence(clusters.centers)

    return {
      ticker,
      regimes,
      currentRegime,
      transitionMatrix,
      regimeStats,
      confidence,
    }
  }

  /**
   * Compute Markov transition probability matrix from regime sequence.
   *
   * P(ij) = count(regime_i -> regime_j) / count(regime_i)
   */
  async regimeTransitionMatrix(params: RegimeDetectionParams): Promise<TransitionMatrixResult> {
    const detection = await this.detectRegimes(params)

    if (detection.error || detection.regimes.length < 2) {
      return {
        ticker: params.ticker,
        matrix: {
          bull: { bull: 0, neutral: 0, bear: 0 },
          neutral: { bull: 0, neutral: 0, bear: 0 },
          bear: { bull: 0, neutral: 0, bear: 0 },
        },
        rawMatrix: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
        interpretation: 'Insufficient data for transition analysis',
      }
    }

    const regimes = detection.regimes.map(r => r.regime)
    const regimeOrder: RegimeType[] = ['bull', 'neutral', 'bear']

    // Build named matrix
    const matrix: Record<RegimeType, Record<RegimeType, number>> = {
      bull: { bull: 0, neutral: 0, bear: 0 },
      neutral: { bull: 0, neutral: 0, bear: 0 },
      bear: { bull: 0, neutral: 0, bear: 0 },
    }

    for (let i = 0; i < regimes.length - 1; i++) {
      const from = regimes[i] as RegimeType
      const to = regimes[i + 1] as RegimeType
      matrix[from][to]++
    }

    // Normalize rows to probabilities
    for (const from of regimeOrder) {
      const total = matrix[from].bull + matrix[from].neutral + matrix[from].bear
      if (total > 0) {
        matrix[from].bull = Number((matrix[from].bull / total).toFixed(4))
        matrix[from].neutral = Number((matrix[from].neutral / total).toFixed(4))
        matrix[from].bear = Number((matrix[from].bear / total).toFixed(4))
      }
    }

    // Interpretation
    const interpretation = this.interpretTransitionMatrix(matrix)

    return {
      ticker: params.ticker,
      matrix,
      rawMatrix: detection.transitionMatrix,
      interpretation,
    }
  }

  /**
   * Regime-aware return forecast using current regime and transition probabilities.
   *
   * Simulates forward returns accounting for regime shifts, producing a more
   * realistic distribution than simple GBM.
   */
  async regimeAdjustedForecast(params: RegimeForecastParams): Promise<RegimeForecastResult> {
    const { ticker, forecastDays } = params

    const detection = await this.detectRegimes({ ticker, lookbackDays: 252 })

    if (detection.error || detection.regimes.length < 10) {
      return {
        ticker,
        forecastDays,
        expectedReturn: 0,
        expectedVolatility: 0,
        returnDistribution: { p5: 0, p25: 0, p50: 0, p75: 0, p95: 0 },
        scenarioAnalysis: { bull: { probability: 0, expectedReturn: 0 }, bear: { probability: 0, expectedReturn: 0 }, neutral: { probability: 0, expectedReturn: 0 } },
        confidence: 0,
        error: 'Insufficient data for regime-based forecasting',
      }
    }

    const currentRegime = detection.currentRegime as RegimeType
    const transitionMatrix = detection.transitionMatrix
    const regimeStats = detection.regimeStats

    const regimeOrder: RegimeType[] = ['bull', 'neutral', 'bear']
    const regimeIdx: Record<RegimeType, number> = { bull: 0, neutral: 1, bear: 2 }

    // Regime-specific daily mean returns and volatilities
    const regimeMeans = regimeOrder.map(r => regimeStats[r].meanReturn / 252)
    const regimeVols = regimeOrder.map(r => regimeStats[r].volatility / Math.sqrt(252))

    // Monte Carlo simulation
    const numPaths = 5000
    const simulatedReturns: number[] = []

    for (let path = 0; path < numPaths; path++) {
      let currentRegimeIdx = regimeIdx[currentRegime]
      let cumulativeReturn = 0

      for (let day = 0; day < forecastDays; day++) {
        // Regime transition
        const rand = Math.random()
        let cumulativeProb = 0
        for (let j = 0; j < 3; j++) {
          cumulativeProb += transitionMatrix[currentRegimeIdx][j]
          if (rand < cumulativeProb) {
            currentRegimeIdx = j
            break
          }
        }

        // Generate return for this day using current regime's parameters
        const mean = regimeMeans[currentRegimeIdx]
        const vol = regimeVols[currentRegimeIdx]
        const z = this.boxMullerRandom()
        cumulativeReturn += mean + vol * z
      }

      simulatedReturns.push(cumulativeReturn)
    }

    // Compute statistics
    simulatedReturns.sort((a, b) => a - b)
    const pct = (p: number) => simulatedReturns[Math.floor((p / 100) * simulatedReturns.length)]

    const expectedReturn = simulatedReturns.reduce((a, b) => a + b, 0) / simulatedReturns.length
    const variance = simulatedReturns.reduce((a, b) => a + (b - expectedReturn) ** 2, 0) / simulatedReturns.length
    const expectedVolatility = Math.sqrt(variance)

    // Scenario analysis: probability of ending in each regime
    const finalRegimeCounts = [0, 0, 0]
    for (let path = 0; path < numPaths; path++) {
      let currentRegimeIdx = regimeIdx[currentRegime]
      for (let day = 0; day < forecastDays; day++) {
        const rand = Math.random()
        let cumulativeProb = 0
        for (let j = 0; j < 3; j++) {
          cumulativeProb += transitionMatrix[currentRegimeIdx][j]
          if (rand < cumulativeProb) {
            currentRegimeIdx = j
            break
          }
        }
      }
      finalRegimeCounts[currentRegimeIdx]++
    }

    const scenarioAnalysis = {
      bull: {
        probability: Number((finalRegimeCounts[0] / numPaths).toFixed(4)),
        expectedReturn: Number(regimeStats.bull.meanReturn.toFixed(6)),
      },
      neutral: {
        probability: Number((finalRegimeCounts[1] / numPaths).toFixed(4)),
        expectedReturn: Number(regimeStats.neutral.meanReturn.toFixed(6)),
      },
      bear: {
        probability: Number((finalRegimeCounts[2] / numPaths).toFixed(4)),
        expectedReturn: Number(regimeStats.bear.meanReturn.toFixed(6)),
      },
    }

    return {
      ticker,
      forecastDays,
      currentRegime,
      expectedReturn: Number(expectedReturn.toFixed(6)),
      expectedVolatility: Number(expectedVolatility.toFixed(6)),
      returnDistribution: {
        p5: Number(pct(5).toFixed(6)),
        p25: Number(pct(25).toFixed(6)),
        p50: Number(pct(50).toFixed(6)),
        p75: Number(pct(75).toFixed(6)),
        p95: Number(pct(95).toFixed(6)),
      },
      scenarioAnalysis,
      confidence: detection.confidence,
    }
  }

  /**
   * Cross-asset regime analysis — detect synchronized regimes across all holdings.
   *
   * Identifies if most holdings are in the same regime (systematic risk) or
   * different regimes (diversified).
   */
  async multiAssetRegimeAnalysis(): Promise<MultiAssetRegimeResult> {
    const holdings = await this.prisma.portfolioHolding.findMany({
      include: { company: true },
    })

    if (holdings.length === 0) {
      return {
        holdings: [],
        regimeAlignment: 0,
        diversificationBenefit: 0,
        systematicRisk: 'unknown',
        summary: 'No holdings found',
        regimeDistribution: { bull: 0, neutral: 0, bear: 0 },
      }
    }

    const tickers = holdings.map(h => h.ticker)
    const weightMap = Object.fromEntries(holdings.map(h => [h.ticker, Number(h.weight)]))

    // Detect regime for each holding
    const regimeResults = await Promise.all(
      tickers.map(ticker => this.detectRegimes({ ticker, lookbackDays: 126 }).catch(() => null)),
    )

    const holdingRegimes: HoldingRegime[] = []
    const regimeCounts: Record<RegimeType, number> = { bull: 0, neutral: 0, bear: 0 }
    let totalWeight = 0
    let weightedRegimeScore = 0

    for (let i = 0; i < tickers.length; i++) {
      const ticker = tickers[i]
      const result = regimeResults[i]
      const weight = weightMap[ticker] || 0
      const regime = result?.currentRegime || 'unknown'

      if (regime !== 'unknown') {
        regimeCounts[regime as RegimeType] = (regimeCounts[regime as RegimeType] || 0) + 1
        weightedRegimeScore += weight * (regime === 'bull' ? 1 : regime === 'neutral' ? 0 : -1)
        totalWeight += weight
      }

      holdingRegimes.push({
        ticker,
        weight,
        regime,
        confidence: result?.confidence || 0,
        transitionMatrix: result?.transitionMatrix || [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
      })
    }

    // Regime alignment: how concentrated are regimes across holdings?
    const validCount = holdingRegimes.filter(h => h.regime !== 'unknown').length
    const maxRegimeCount = Math.max(regimeCounts.bull, regimeCounts.neutral, regimeCounts.bear)
    const regimeAlignment = validCount > 0 ? maxRegimeCount / validCount : 0

    // Diversification benefit: higher when regimes are mixed
    const diversificationBenefit = 1 - regimeAlignment

    // Systematic risk assessment
    let systematicRisk: string
    if (regimeAlignment > 0.7 && regimeCounts.bear > regimeCounts.bull) {
      systematicRisk = 'high'
    } else if (regimeAlignment > 0.5) {
      systematicRisk = 'moderate'
    } else {
      systematicRisk = 'low'
    }

    const dominantRegime = regimeCounts.bull >= regimeCounts.neutral && regimeCounts.bull >= regimeCounts.bear
      ? 'bull'
      : regimeCounts.neutral >= regimeCounts.bull && regimeCounts.neutral >= regimeCounts.bear
        ? 'neutral'
        : 'bear'

    return {
      holdings: holdingRegimes,
      regimeAlignment: Number(regimeAlignment.toFixed(4)),
      diversificationBenefit: Number(diversificationBenefit.toFixed(4)),
      systematicRisk,
      summary: `${validCount} of ${tickers.length} holdings analyzed. ${Math.round(regimeAlignment * 100)}% in ${dominantRegime} regime. Systematic risk: ${systematicRisk}.`,
      regimeDistribution: {
        bull: regimeCounts.bull,
        neutral: regimeCounts.neutral,
        bear: regimeCounts.bear,
      },
    }
  }

  // ── Private helpers ──

  /**
   * K-means clustering on 2D features.
   */
  private kMeans(data: number[][], k: number, maxIter: number): { centers: number[][]; assignments: number[] } {
    const n = data.length
    const dim = data[0].length

    // Initialize centers: spread across data range
    const minVals = Array(dim).fill(Infinity)
    const maxVals = Array(dim).fill(-Infinity)
    for (const point of data) {
      for (let d = 0; d < dim; d++) {
        minVals[d] = Math.min(minVals[d], point[d])
        maxVals[d] = Math.max(maxVals[d], point[d])
      }
    }

    // Initialize with specific centers for regime detection
    // Center 0: high return, low vol (bull)
    // Center 1: mid return, mid vol (neutral)
    // Center 2: low return, high vol (bear)
    const centers: number[][] = [
      [maxVals[0] * 0.7 + minVals[0] * 0.3, minVals[1] * 0.7 + maxVals[1] * 0.3],
      [(minVals[0] + maxVals[0]) / 2, (minVals[1] + maxVals[1]) / 2],
      [minVals[0] * 0.7 + maxVals[0] * 0.3, maxVals[1] * 0.7 + minVals[1] * 0.3],
    ]

    let assignments = Array(n).fill(0)

    for (let iter = 0; iter < maxIter; iter++) {
      // Assign each point to nearest center
      const newAssignments: number[] = []
      for (const point of data) {
        let minDist = Infinity
        let bestCluster = 0
        for (let c = 0; c < k; c++) {
          let dist = 0
          for (let d = 0; d < dim; d++) {
            dist += (point[d] - centers[c][d]) ** 2
          }
          if (dist < minDist) {
            minDist = dist
            bestCluster = c
          }
        }
        newAssignments.push(bestCluster)
      }

      // Check convergence
      if (newAssignments.every((a, i) => a === assignments[i])) break
      assignments = newAssignments

      // Update centers
      const sums: number[][] = Array.from({ length: k }, () => Array(dim).fill(0))
      const counts = Array(k).fill(0)
      for (let i = 0; i < n; i++) {
        const c = assignments[i]
        counts[c]++
        for (let d = 0; d < dim; d++) {
          sums[c][d] += data[i][d]
        }
      }
      for (let c = 0; c < k; c++) {
        if (counts[c] > 0) {
          for (let d = 0; d < dim; d++) {
            centers[c][d] = sums[c][d] / counts[c]
          }
        }
      }
    }

    return { centers, assignments }
  }

  /**
   * Label clusters based on their center characteristics.
   */
  private labelClusters(centers: number[][]): RegimeType[] {
    // Score each center: bull = high mean + low vol, bear = low mean + high vol
    const scores = centers.map(([mean, vol]) => ({ mean, vol, bullScore: mean - vol, bearScore: -mean + vol }))

    const labels: RegimeType[] = ['neutral', 'neutral', 'neutral']
    const used = [false, false, false]

    // Assign bull to highest bullScore
    let bestBull = 0
    for (let i = 1; i < 3; i++) {
      if (scores[i].bullScore > scores[bestBull].bullScore) bestBull = i
    }
    labels[bestBull] = 'bull'
    used[bestBull] = true

    // Assign bear to highest bearScore among remaining
    let bestBear = -1
    for (let i = 0; i < 3; i++) {
      if (!used[i] && (bestBear === -1 || scores[i].bearScore > scores[bestBear].bearScore)) {
        bestBear = i
      }
    }
    if (bestBear >= 0) {
      labels[bestBear] = 'bear'
      used[bestBear] = true
    }

    // Remaining is neutral
    for (let i = 0; i < 3; i++) {
      if (!used[i]) {
        labels[i] = 'neutral'
        break
      }
    }

    return labels
  }

  /**
   * Compute transition probability matrix from regime sequence.
   */
  private computeTransitionMatrix(regimes: string[]): number[][] {
    const regimeOrder: RegimeType[] = ['bull', 'neutral', 'bear']
    const regimeIdx: Record<string, number> = { bull: 0, neutral: 1, bear: 2 }

    const counts = Array.from({ length: 3 }, () => Array(3).fill(0))

    for (let i = 0; i < regimes.length - 1; i++) {
      const from = regimeIdx[regimes[i]]
      const to = regimeIdx[regimes[i + 1]]
      if (from !== undefined && to !== undefined) {
        counts[from][to]++
      }
    }

    // Normalize rows
    const matrix: number[][] = []
    for (let i = 0; i < 3; i++) {
      const total = counts[i].reduce((a, b) => a + b, 0)
      if (total > 0) {
        matrix.push(counts[i].map(c => Number((c / total).toFixed(4))))
      } else {
        matrix.push([0, 0, 0])
      }
    }

    return matrix
  }

  /**
   * Compute per-regime statistics.
   */
  private computeRegimeStats(
    regimes: RegimeDay[],
    dailyReturns: number[],
  ): Record<RegimeType, { days: number; pct: number; meanReturn: number; volatility: number }> {
    const regimeOrder: RegimeType[] = ['bull', 'neutral', 'bear']
    const stats: Record<string, { returns: number[] }> = {}
    for (const r of regimeOrder) stats[r] = { returns: [] }

    for (let i = 0; i < regimes.length; i++) {
      const regime = regimes[i].regime as RegimeType
      const dayIdx = i + 19 // offset for 20-day window
      if (dayIdx < dailyReturns.length) {
        stats[regime].returns.push(dailyReturns[dayIdx])
      }
    }

    const totalDays = regimes.length || 1
    const result: Record<RegimeType, { days: number; pct: number; meanReturn: number; volatility: number }> = {} as any

    for (const regime of regimeOrder) {
      const returns = stats[regime].returns
      const days = returns.length
      const mean = days > 0 ? returns.reduce((a, b) => a + b, 0) / days : 0
      const vol = days > 1 ? Math.sqrt(returns.reduce((a, b) => a + (b - mean) ** 2, 0) / days) : 0

      result[regime] = {
        days,
        pct: Number(((days / totalDays) * 100).toFixed(1)),
        meanReturn: Number((mean * 252).toFixed(4)),
        volatility: Number((vol * Math.sqrt(252)).toFixed(4)),
      }
    }

    return result
  }

  /**
   * Compute cluster confidence based on inter-cluster separation.
   */
  private computeClusterConfidence(centers: number[][]): number {
    if (centers.length < 2) return 0

    // Average pairwise distance between centers
    let totalDist = 0
    let pairs = 0
    for (let i = 0; i < centers.length; i++) {
      for (let j = i + 1; j < centers.length; j++) {
        let dist = 0
        for (let d = 0; d < centers[i].length; d++) {
          dist += (centers[i][d] - centers[j][d]) ** 2
        }
        totalDist += Math.sqrt(dist)
        pairs++
      }
    }

    const avgDist = pairs > 0 ? totalDist / pairs : 0
    // Normalize to 0-1 range (heuristic)
    return Math.min(1, avgDist / 0.5)
  }

  /**
   * Box-Muller transform for generating standard normal random numbers.
   */
  private boxMullerRandom(): number {
    let u1 = 0, u2 = 0
    while (u1 === 0) u1 = Math.random()
    u2 = Math.random()
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
  }

  /**
   * Interpret transition matrix into human-readable insights.
   */
  private interpretTransitionMatrix(
    matrix: Record<RegimeType, Record<RegimeType, number>>,
  ): string {
    const parts: string[] = []

    // Bull regime persistence
    const bullPersistence = matrix.bull.bull
    if (bullPersistence > 0.7) {
      parts.push('Bull markets tend to persist (>70% chance of staying bull)')
    } else if (bullPersistence < 0.4) {
      parts.push('Bull markets are unstable (frequent transitions)')
    }

    // Bear regime persistence
    const bearPersistence = matrix.bear.bear
    if (bearPersistence > 0.7) {
      parts.push('Bear markets tend to persist — exits are difficult')
    }

    // Bull to bear transition
    if (matrix.bull.bear > 0.2) {
      parts.push('Significant risk of sudden bull-to-bear transitions')
    }

    // Bear to bull transition
    if (matrix.bear.bull > 0.15) {
      parts.push('Bear markets show recovery potential')
    }

    if (parts.length === 0) {
      parts.push('Regime transitions are relatively balanced')
    }

    return parts.join('. ') + '.'
  }
}

// ── Types ──

type RegimeType = 'bull' | 'neutral' | 'bear'

interface RegimeDay {
  date: Date
  regime: RegimeType
  returnMean: number
  returnVol: number
}

interface RegimeDetectionParams {
  ticker: string
  lookbackDays?: number
}

export interface RegimeDetectionResult {
  ticker: string
  regimes: RegimeDay[]
  currentRegime: string
  transitionMatrix: number[][]
  regimeStats: Record<RegimeType, { days: number; pct: number; meanReturn: number; volatility: number }>
  confidence: number
  error?: string
}

export interface TransitionMatrixResult {
  ticker: string
  matrix: Record<RegimeType, Record<RegimeType, number>>
  rawMatrix: number[][]
  interpretation: string
}

interface RegimeForecastParams {
  ticker: string
  forecastDays: number
}

export interface RegimeForecastResult {
  ticker: string
  forecastDays: number
  currentRegime?: string
  expectedReturn: number
  expectedVolatility: number
  returnDistribution: {
    p5: number
    p25: number
    p50: number
    p75: number
    p95: number
  }
  scenarioAnalysis: {
    bull: { probability: number; expectedReturn: number }
    neutral: { probability: number; expectedReturn: number }
    bear: { probability: number; expectedReturn: number }
  }
  confidence: number
  error?: string
}

interface HoldingRegime {
  ticker: string
  weight: number
  regime: string
  confidence: number
  transitionMatrix: number[][]
}

export interface MultiAssetRegimeResult {
  holdings: HoldingRegime[]
  regimeAlignment: number
  diversificationBenefit: number
  systematicRisk: string
  summary: string
  regimeDistribution: {
    bull: number
    neutral: number
    bear: number
  }
}
