import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

// ── Interfaces ──

export interface OptimizationConstraints {
  maxWeight?: number
  minWeight?: number
  maxSectorWeight?: Record<string, number>
}

export interface MVOParams {
  tickers: string[]
  targetReturn?: number
  riskAversion?: number
  constraints?: OptimizationConstraints
}

export interface FrontierParams {
  tickers: string[]
  numPoints?: number
}

export interface RiskParityParams {
  tickers: string[]
}

export interface KellyParams {
  ticker: string
  winRate: number
  avgWin: number
  avgLoss: number
}

export interface RebalanceParams {
  currentWeights: Record<string, number>
  targetWeights: Record<string, number>
  turnoverLimit?: number
}

export interface MVOOptimalWeights {
  ticker: string
  weight: number
}

export interface MVOResult {
  weights: MVOOptimalWeights[]
  expectedReturn: number
  expectedVolatility: number
  sharpeRatio: number
  iterations: number
}

export interface FrontierPoint {
  targetReturn: number
  volatility: number
  sharpeRatio: number
  weights: MVOOptimalWeights[]
}

export interface EfficientFrontierResult {
  points: FrontierPoint[]
  tangencyPortfolio: FrontierPoint
  minimumVariancePortfolio: FrontierPoint
}

export interface RiskParityResult {
  weights: MVOOptimalWeights[]
  riskContributions: { ticker: string; contribution: number }[]
  portfolioVolatility: number
  iterations: number
  converged: boolean
}

export interface KellyResult {
  ticker: string
  fullKelly: number
  halfKelly: number
  recommendedSize: number
  capped: boolean
}

export interface RebalanceTrade {
  ticker: string
  currentWeight: number
  targetWeight: number
  change: number
  action: 'buy' | 'sell' | 'hold'
}

export interface RebalanceResult {
  trades: RebalanceTrade[]
  estimatedTurnover: number
  turnoverLimited: boolean
  positionsToIncrease: string[]
  positionsToDecrease: string[]
}

@Injectable()
export class PortfolioOptimizerService {
  private readonly logger = new Logger(PortfolioOptimizerService.name)
  private readonly TRADING_DAYS = 252
  private readonly RISK_FREE_RATE = 0.045
  private readonly MAX_ITERATIONS = 1000
  private readonly TOLERANCE = 1e-8
  private readonly LOOKBACK_DAYS = 90

  constructor(private prisma: PrismaService) {}

  // ═══════════════════════════════════════════
  // Matrix Operations
  // ═══════════════════════════════════════════

  /**
   * Matrix multiplication: A (m×n) × B (n×p) → C (m×p)
   */
  private matMul(A: number[][], B: number[][]): number[][] {
    const m = A.length
    const n = A[0].length
    const p = B[0].length
    const C: number[][] = Array.from({ length: m }, () => Array(p).fill(0))
    for (let i = 0; i < m; i++) {
      for (let k = 0; k < n; k++) {
        if (A[i][k] === 0) continue
        for (let j = 0; j < p; j++) {
          C[i][j] += A[i][k] * B[k][j]
        }
      }
    }
    return C
  }

  /**
   * Matrix transpose: A (m×n) → A^T (n×m)
   */
  private matTranspose(A: number[][]): number[][] {
    const m = A.length
    const n = A[0].length
    const T: number[][] = Array.from({ length: n }, () => Array(m).fill(0))
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < n; j++) {
        T[j][i] = A[i][j]
      }
    }
    return T
  }

  /**
   * Matrix inversion using Gauss-Jordan elimination.
   * Works for small matrices (up to ~20×20).
   * Returns null if singular.
   */
  private matInvert(A: number[][]): number[][] | null {
    const n = A.length
    // Create augmented matrix [A | I]
    const aug: number[][] = Array.from({ length: n }, (_, i) => [
      ...A[i].slice(),
      ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
    ])

    for (let col = 0; col < n; col++) {
      // Partial pivoting
      let maxRow = col
      let maxVal = Math.abs(aug[col][col])
      for (let row = col + 1; row < n; row++) {
        const val = Math.abs(aug[row][col])
        if (val > maxVal) {
          maxVal = val
          maxRow = row
        }
      }

      if (maxVal < 1e-12) {
        return null // Singular matrix
      }

      if (maxRow !== col) {
        [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]]
      }

      // Scale pivot row
      const pivot = aug[col][col]
      for (let j = 0; j < 2 * n; j++) {
        aug[col][j] /= pivot
      }

      // Eliminate column
      for (let row = 0; row < n; row++) {
        if (row === col) continue
        const factor = aug[row][col]
        for (let j = 0; j < 2 * n; j++) {
          aug[row][j] -= factor * aug[col][j]
        }
      }
    }

    // Extract inverse from augmented matrix
    return aug.map(row => row.slice(n))
  }

  /**
   * Dot product of two vectors
   */
  private dot(a: number[], b: number[]): number {
    let sum = 0
    for (let i = 0; i < a.length; i++) {
      sum += a[i] * b[i]
    }
    return sum
  }

  /**
   * Matrix-vector multiplication: A (n×n) × v (n) → result (n)
   */
  private matVecMul(A: number[][], v: number[]): number[] {
    const n = A.length
    const result: number[] = Array(n).fill(0)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        result[i] += A[i][j] * v[j]
      }
    }
    return result
  }

  /**
   * Quadratic form: w^T * Sigma * w
   */
  private quadraticForm(Sigma: number[][], w: number[]): number {
    const sw = this.matVecMul(Sigma, w)
    return this.dot(w, sw)
  }

  // ═══════════════════════════════════════════
  // Data Fetching & Return Computation
  // ═══════════════════════════════════════════

  /**
   * Fetch price history and compute annualized returns + covariance matrix.
   */
  private async fetchReturnsAndCovariance(
    tickers: string[],
  ): Promise<{
    returns: number[][]
    expectedReturns: number[]
    covMatrix: number[][]
    n: number
  } | null> {
    const since = new Date(Date.now() - this.LOOKBACK_DAYS * 24 * 60 * 60 * 1000)

    const histories = await this.prisma.priceHistory.findMany({
      where: { ticker: { in: tickers }, date: { gte: since } },
      orderBy: [{ ticker: 'asc' }, { date: 'asc' }],
    })

    // Group prices by ticker
    const pricesByTicker: Record<string, number[]> = {}
    for (const h of histories) {
      if (!pricesByTicker[h.ticker]) pricesByTicker[h.ticker] = []
      pricesByTicker[h.ticker].push(Number(h.close))
    }

    // Compute daily returns per ticker
    const returnsByTicker: Record<string, number[]> = {}
    for (const ticker of tickers) {
      const prices = pricesByTicker[ticker]
      if (!prices || prices.length < 10) {
        this.logger.warn(`Insufficient price data for ${ticker} (${prices?.length || 0} points)`)
        continue
      }
      returnsByTicker[ticker] = []
      for (let i = 1; i < prices.length; i++) {
        returnsByTicker[ticker].push((prices[i] - prices[i - 1]) / prices[i - 1])
      }
    }

    const validTickers = Object.keys(returnsByTicker)
    if (validTickers.length < 2) {
      this.logger.error('Insufficient valid tickers for optimization')
      return null
    }

    // Align returns by minimum length
    const minLen = Math.min(...Object.values(returnsByTicker).map(r => r.length))
    if (minLen < 10) {
      this.logger.error('Insufficient overlapping return data')
      return null
    }

    const n = validTickers.length

    // Build returns matrix: each row is a day, each column is a ticker
    const returns: number[][] = []
    for (let i = 0; i < minLen; i++) {
      const row: number[] = []
      for (const ticker of validTickers) {
        row.push(returnsByTicker[ticker][i])
      }
      returns.push(row)
    }

    // Compute expected annualized returns (mean daily return * 252)
    const expectedReturns: number[] = []
    for (let j = 0; j < n; j++) {
      let sum = 0
      for (let i = 0; i < minLen; i++) {
        sum += returns[i][j]
      }
      expectedReturns.push((sum / minLen) * this.TRADING_DAYS)
    }

    // Compute covariance matrix (annualized: daily cov * 252)
    const covMatrix: number[][] = Array.from({ length: n }, () => Array(n).fill(0))
    for (let j1 = 0; j1 < n; j1++) {
      for (let j2 = j1; j2 < n; j2++) {
        let sum = 0
        for (let i = 0; i < minLen; i++) {
          sum += returns[i][j1] * returns[i][j2]
        }
        const cov = (sum / minLen) * this.TRADING_DAYS
        covMatrix[j1][j2] = cov
        covMatrix[j2][j1] = cov
      }
    }

    return { returns, expectedReturns, covMatrix, n }
  }

  // ═══════════════════════════════════════════
  // 1. Mean-Variance Optimization
  // ═══════════════════════════════════════════

  /**
   * Markowitz Mean-Variance Optimization.
   * Maximizes: w' * mu - (riskAversion/2) * w' * Sigma * w
   * Subject to: sum(w) = 1, minWeight <= w_i <= maxWeight
   * If targetReturn is specified: minimize w' * Sigma * w s.t. w' * mu = targetReturn
   */
  async optimizeMeanVariance(params: MVOParams): Promise<MVOResult> {
    const { tickers, targetReturn, riskAversion = 3, constraints = {} } = params
    const { maxWeight = 0.40, minWeight = 0.0 } = constraints

    if (tickers.length < 2) {
      throw new Error('At least 2 tickers required for optimization')
    }

    const data = await this.fetchReturnsAndCovariance(tickers)
    if (!data) {
      throw new Error('Insufficient data for optimization')
    }

    const { expectedReturns: mu, covMatrix: Sigma, n } = data

    let weights: number[]

    if (targetReturn !== undefined) {
      // Minimum variance portfolio for a target return
      weights = this.minVarianceForTargetReturn(mu, Sigma, targetReturn, minWeight, maxWeight, n)
    } else {
      // Maximize utility: w' * mu - (riskAversion/2) * w' * Sigma * w
      weights = this.maximizeUtility(mu, Sigma, riskAversion, minWeight, maxWeight, n)
    }

    // Compute portfolio metrics
    const portReturn = this.dot(weights, mu)
    const portVariance = this.quadraticForm(Sigma, weights)
    const portVolatility = Math.sqrt(Math.max(portVariance, 0))
    const sharpeRatio = portVolatility > 0 ? (portReturn - this.RISK_FREE_RATE) / portVolatility : 0

    const weightResult: MVOOptimalWeights[] = tickers.map((ticker, i) => ({
      ticker,
      weight: Number(weights[i].toFixed(6)),
    }))

    return {
      weights: weightResult,
      expectedReturn: Number(portReturn.toFixed(4)),
      expectedVolatility: Number(portVolatility.toFixed(4)),
      sharpeRatio: Number(sharpeRatio.toFixed(4)),
      iterations: this.MAX_ITERATIONS,
    }
  }

  /**
   * Projected gradient descent for utility maximization.
   */
  private maximizeUtility(
    mu: number[],
    Sigma: number[][],
    riskAversion: number,
    minW: number,
    maxW: number,
    n: number,
  ): number[] {
    // Start with equal weights
    let w = Array(n).fill(1 / n)

    let bestW = [...w]
    let bestObj = -Infinity

    const stepSize = 0.01
    let lr = stepSize

    for (let iter = 0; iter < this.MAX_ITERATIONS; iter++) {
      // Gradient of utility: mu - riskAversion * Sigma * w
      const SigmaW = this.matVecMul(Sigma, w)
      const grad: number[] = []
      for (let i = 0; i < n; i++) {
        grad.push(mu[i] - riskAversion * SigmaW[i])
      }

      // Gradient ascent step
      const wNew: number[] = []
      for (let i = 0; i < n; i++) {
        wNew.push(w[i] + lr * grad[i])
      }

      // Project onto constraints
      this.projectWeights(wNew, minW, maxW)

      // Evaluate objective
      const obj = this.dot(wNew, mu) - (riskAversion / 2) * this.quadraticForm(Sigma, wNew)

      if (obj > bestObj) {
        bestObj = obj
        bestW = [...wNew]
      }

      // Check convergence
      let change = 0
      for (let i = 0; i < n; i++) {
        change += (wNew[i] - w[i]) ** 2
      }
      change = Math.sqrt(change)

      if (change < this.TOLERANCE) {
        break
      }

      w = wNew

      // Adaptive learning rate
      if (iter > 0 && iter % 100 === 0) {
        lr *= 0.9
      }
    }

    return bestW
  }

  /**
   * Find minimum variance portfolio for a target return.
   */
  private minVarianceForTargetReturn(
    mu: number[],
    Sigma: number[][],
    targetRet: number,
    minW: number,
    maxW: number,
    n: number,
  ): number[] {
    // Use augmented Lagrangian / penalty method
    let w = Array(n).fill(1 / n)

    let bestW = [...w]
    let bestVar = this.quadraticForm(Sigma, w)

    const lr = 0.005
    const penaltyLambda = 10.0
    const penaltyMu = 10.0

    for (let iter = 0; iter < this.MAX_ITERATIONS; iter++) {
      // Gradient of variance: 2 * Sigma * w
      const SigmaW = this.matVecMul(Sigma, w)
      const gradVar: number[] = []
      for (let i = 0; i < n; i++) {
        gradVar.push(2 * SigmaW[i])
      }

      // Gradient of return constraint penalty: -2 * penaltyMu * (w'mu - targetRet) * mu
      const wMu = this.dot(w, mu)
      const retError = wMu - targetRet
      const gradRet: number[] = []
      for (let i = 0; i < n; i++) {
        gradRet.push(-2 * penaltyMu * retError * mu[i])
      }

      // Combined gradient
      const grad: number[] = []
      for (let i = 0; i < n; i++) {
        grad.push(gradVar[i] + gradRet[i])
      }

      // Gradient descent
      const wNew: number[] = []
      for (let i = 0; i < n; i++) {
        wNew.push(w[i] - lr * grad[i])
      }

      this.projectWeights(wNew, minW, maxW)

      const variance = this.quadraticForm(Sigma, wNew)
      if (variance < bestVar) {
        bestVar = variance
        bestW = [...wNew]
      }

      let change = 0
      for (let i = 0; i < n; i++) {
        change += (wNew[i] - w[i]) ** 2
      }
      change = Math.sqrt(change)

      if (change < this.TOLERANCE) {
        break
      }

      w = wNew
    }

    return bestW
  }

  /**
   * Project weights onto simplex with box constraints.
   * Ensures: minW <= w_i <= maxW, sum(w) = 1
   */
  private projectWeights(w: number[], minW: number, maxW: number): void {
    const n = w.length

    // Clamp to box constraints
    for (let i = 0; i < n; i++) {
      w[i] = Math.max(minW, Math.min(maxW, w[i]))
    }

    // Project onto simplex: adjust so sum = 1
    let sum = w.reduce((a, b) => a + b, 0)
    if (Math.abs(sum - 1.0) < 1e-10) return

    // Normalize
    for (let i = 0; i < n; i++) {
      w[i] /= sum
    }

    // Re-clamp (normalization may have violated box constraints)
    let changed = true
    let iterations = 0
    while (changed && iterations < 50) {
      changed = false
      iterations++
      for (let i = 0; i < n; i++) {
        const clamped = Math.max(minW, Math.min(maxW, w[i]))
        if (clamped !== w[i]) {
          w[i] = clamped
          changed = true
        }
      }
      sum = w.reduce((a, b) => a + b, 0)
      if (Math.abs(sum - 1.0) < 1e-10) return
      // Redistribute the residual proportionally among non-boundary weights
      const residual = 1.0 - sum
      const freeIndices: number[] = []
      for (let i = 0; i < n; i++) {
        if (w[i] > minW + 1e-10 && w[i] < maxW - 1e-10) {
          freeIndices.push(i)
        }
      }
      if (freeIndices.length === 0) {
        // All at boundaries, just normalize
        for (let i = 0; i < n; i++) {
          w[i] /= sum
        }
        return
      }
      for (const i of freeIndices) {
        w[i] += residual / freeIndices.length
      }
    }

    // Final normalization
    sum = w.reduce((a, b) => a + b, 0)
    if (Math.abs(sum) > 1e-10) {
      for (let i = 0; i < n; i++) {
        w[i] /= sum
      }
    }
  }

  // ═══════════════════════════════════════════
  // 2. Efficient Frontier
  // ═══════════════════════════════════════════

  /**
   * Generate points along the efficient frontier.
   */
  async generateEfficientFrontier(params: FrontierParams): Promise<EfficientFrontierResult> {
    const { tickers, numPoints = 30 } = params

    if (tickers.length < 2) {
      throw new Error('At least 2 tickers required')
    }

    const data = await this.fetchReturnsAndCovariance(tickers)
    if (!data) {
      throw new Error('Insufficient data for frontier generation')
    }

    const { expectedReturns: mu, covMatrix: Sigma, n } = data

    // Find min and max achievable returns
    const minRet = Math.min(...mu)
    const maxRet = Math.max(...mu)

    // Refine range by finding actual min-var and max-return portfolios
    const minVarWeights = this.minVarianceForTargetReturn(mu, Sigma, minRet, 0.0, 0.40, n)
    const minVarRet = this.dot(minVarWeights, mu)

    const maxRetWeights = this.maximizeUtility(mu, Sigma, 0.1, 0.0, 0.40, n)
    const maxAchievableRet = this.dot(maxRetWeights, mu)

    const retRange = maxAchievableRet - minVarRet
    const startRet = minVarRet
    const endRet = maxAchievableRet

    const points: FrontierPoint[] = []

    for (let i = 0; i < numPoints; i++) {
      const targetRet = startRet + (endRet - startRet) * (i / (numPoints - 1))
      const weights = this.minVarianceForTargetReturn(mu, Sigma, targetRet, 0.0, 0.40, n)

      const portReturn = this.dot(weights, mu)
      const portVariance = this.quadraticForm(Sigma, weights)
      const portVolatility = Math.sqrt(Math.max(portVariance, 0))
      const sharpe = portVolatility > 0 ? (portReturn - this.RISK_FREE_RATE) / portVolatility : 0

      points.push({
        targetReturn: Number(portReturn.toFixed(4)),
        volatility: Number(portVolatility.toFixed(4)),
        sharpeRatio: Number(sharpe.toFixed(4)),
        weights: tickers.map((ticker, j) => ({
          ticker,
          weight: Number(weights[j].toFixed(6)),
        })),
      })
    }

    // Identify tangency portfolio (max Sharpe)
    let tangencyIdx = 0
    let maxSharpe = -Infinity
    for (let i = 0; i < points.length; i++) {
      if (points[i].sharpeRatio > maxSharpe) {
        maxSharpe = points[i].sharpeRatio
        tangencyIdx = i
      }
    }

    // Identify minimum variance portfolio
    let minVarIdx = 0
    let minVol = Infinity
    for (let i = 0; i < points.length; i++) {
      if (points[i].volatility < minVol) {
        minVol = points[i].volatility
        minVarIdx = i
      }
    }

    return {
      points,
      tangencyPortfolio: points[tangencyIdx],
      minimumVariancePortfolio: points[minVarIdx],
    }
  }

  // ═══════════════════════════════════════════
  // 3. Risk Parity Portfolio
  // ═══════════════════════════════════════════

  /**
   * Risk parity: each asset contributes equally to portfolio risk.
   * Uses iterative optimization with risk contribution equalization.
   */
  async optimizeRiskParity(params: RiskParityParams): Promise<RiskParityResult> {
    const { tickers } = params

    if (tickers.length < 2) {
      throw new Error('At least 2 tickers required')
    }

    const data = await this.fetchReturnsAndCovariance(tickers)
    if (!data) {
      throw new Error('Insufficient data for risk parity')
    }

    const { covMatrix: Sigma, n } = data
    const targetRC = 1.0 / n // Each asset should contribute 1/n of total risk

    // Start with equal weights
    let w = Array(n).fill(1 / n)

    let converged = false
    let iterations = 0
    const tolerance = 0.001

    for (let iter = 0; iter < 100; iter++) {
      iterations++

      // Compute marginal risk contribution: MRC = Sigma * w
      const MRC = this.matVecMul(Sigma, w)

      // Compute risk contribution: RC_i = w_i * MRC_i
      const RC: number[] = []
      for (let i = 0; i < n; i++) {
        RC.push(w[i] * MRC[i])
      }

      // Total portfolio risk
      const totalRisk = RC.reduce((a, b) => a + b, 0)
      if (totalRisk < 1e-12) break

      // Normalized risk contributions
      const normRC = RC.map(rc => rc / totalRisk)

      // Check convergence: max deviation from target
      let maxDeviation = 0
      for (let i = 0; i < n; i++) {
        const dev = Math.abs(normRC[i] - targetRC)
        if (dev > maxDeviation) maxDeviation = dev
      }

      if (maxDeviation < tolerance) {
        converged = true
        break
      }

      // Adjust weights: increase weight of under-contributing assets
      // and decrease weight of over-contributing assets
      const wNew: number[] = []
      for (let i = 0; i < n; i++) {
        if (normRC[i] < 1e-12) {
          wNew.push(w[i] * 1.1)
        } else {
          // Scale inversely to risk contribution
          wNew.push(w[i] * (targetRC / normRC[i]) ** 0.3)
        }
      }

      // Normalize to sum to 1
      const sum = wNew.reduce((a, b) => a + b, 0)
      for (let i = 0; i < n; i++) {
        wNew[i] /= sum
      }

      // Ensure non-negative
      for (let i = 0; i < n; i++) {
        wNew[i] = Math.max(0, wNew[i])
      }
      const sum2 = wNew.reduce((a, b) => a + b, 0)
      if (sum2 > 0) {
        for (let i = 0; i < n; i++) {
          wNew[i] /= sum2
        }
      }

      w = wNew
    }

    // Final risk contributions
    const MRC = this.matVecMul(Sigma, w)
    const RC: number[] = []
    for (let i = 0; i < n; i++) {
      RC.push(w[i] * MRC[i])
    }
    const totalRisk = RC.reduce((a, b) => a + b, 0)
    const portVolatility = Math.sqrt(Math.max(totalRisk, 0))

    const riskContributions = tickers.map((ticker, i) => ({
      ticker,
      contribution: Number((totalRisk > 0 ? RC[i] / totalRisk : 0).toFixed(6)),
    }))

    return {
      weights: tickers.map((ticker, i) => ({
        ticker,
        weight: Number(w[i].toFixed(6)),
      })),
      riskContributions,
      portfolioVolatility: Number(portVolatility.toFixed(4)),
      iterations,
      converged,
    }
  }

  // ═══════════════════════════════════════════
  // 4. Kelly Criterion Position Sizing
  // ═══════════════════════════════════════════

  /**
   * Kelly Criterion: f* = (p * b - q) / b
   * where p = win probability, q = 1-p, b = avgWin / avgLoss
   */
  kellyCriterion(params: KellyParams): KellyResult {
    const { ticker, winRate, avgWin, avgLoss } = params

    if (avgLoss <= 0) {
      throw new Error('avgLoss must be positive')
    }
    if (winRate < 0 || winRate > 1) {
      throw new Error('winRate must be between 0 and 1')
    }

    const p = winRate
    const q = 1 - p
    const b = avgWin / avgLoss // payoff ratio

    // Full Kelly fraction
    const fullKelly = (p * b - q) / b

    // Half Kelly (more conservative)
    const halfKelly = fullKelly / 2

    // Cap at 25% to avoid overconcentration
    const maxPosition = 0.25
    const cappedFull = Math.max(0, Math.min(fullKelly, maxPosition))
    const cappedHalf = Math.max(0, Math.min(halfKelly, maxPosition))

    // Recommended: use half Kelly, capped
    const recommended = cappedHalf

    return {
      ticker,
      fullKelly: Number(fullKelly.toFixed(4)),
      halfKelly: Number(halfKelly.toFixed(4)),
      recommendedSize: Number(recommended.toFixed(4)),
      capped: fullKelly > maxPosition || fullKelly < 0,
    }
  }

  // ═══════════════════════════════════════════
  // 5. Portfolio Rebalancing Suggestion
  // ═══════════════════════════════════════════

  /**
   * Suggest trades to rebalance from current to target weights.
   * Respects turnover limit if specified.
   */
  suggestRebalance(params: RebalanceParams): RebalanceResult {
    const { currentWeights, targetWeights, turnoverLimit } = params

    const allTickers = new Set([
      ...Object.keys(currentWeights),
      ...Object.keys(targetWeights),
    ])

    const trades: RebalanceTrade[] = []
    let totalAbsChange = 0

    // Calculate raw changes
    const changes: { ticker: string; change: number }[] = []
    for (const ticker of allTickers) {
      const current = currentWeights[ticker] || 0
      const target = targetWeights[ticker] || 0
      const change = target - current
      changes.push({ ticker, change })
      totalAbsChange += Math.abs(change)
    }

    let turnoverLimited = false
    let finalChanges = changes

    // Apply turnover limit if specified
    if (turnoverLimit !== undefined && turnoverLimit > 0 && totalAbsChange > turnoverLimit) {
      turnoverLimited = true
      // Scale down all changes proportionally
      const scale = turnoverLimit / totalAbsChange
      finalChanges = changes.map(c => ({
        ticker: c.ticker,
        change: c.change * scale,
      }))
    }

    // Build trade objects
    const positionsToIncrease: string[] = []
    const positionsToDecrease: string[] = []

    for (const c of finalChanges) {
      const current = currentWeights[c.ticker] || 0
      const newTarget = current + c.change
      const action: 'buy' | 'sell' | 'hold' =
        c.change > 0.001 ? 'buy' : c.change < -0.001 ? 'sell' : 'hold'

      trades.push({
        ticker: c.ticker,
        currentWeight: Number(current.toFixed(4)),
        targetWeight: Number(newTarget.toFixed(4)),
        change: Number(c.change.toFixed(4)),
        action,
      })

      if (action === 'buy') positionsToIncrease.push(c.ticker)
      if (action === 'sell') positionsToDecrease.push(c.ticker)
    }

    // Estimated turnover: sum of absolute changes / 2 (since each trade has a buyer and seller)
    const estimatedTurnover = Number(
      (finalChanges.reduce((a, c) => a + Math.abs(c.change), 0) / 2).toFixed(4),
    )

    return {
      trades,
      estimatedTurnover,
      turnoverLimited,
      positionsToIncrease,
      positionsToDecrease,
    }
  }
}
