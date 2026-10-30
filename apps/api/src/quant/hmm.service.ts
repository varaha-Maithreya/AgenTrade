import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

interface GaussianParams {
  mean: number
  variance: number
}

export interface HMMResult {
  ticker:          string
  lookbackDays:    number
  numStates:       number
  // Decoded state sequence (Viterbi)
  stateSequence:   number[]          // 0, 1 (or 0,1,2 for 3 states)
  // Current (last observed) state
  currentState:    number
  currentLabel:    string            // 'BULL' | 'BEAR' | 'NEUTRAL'
  currentStateProb: number           // Forward probability for current state
  // Per-state params
  states: Array<{
    id:              number
    label:           string
    meanReturn:      number          // avg daily return in this state
    volatility:       number          // std dev of daily returns
    stayProbability: number          // diagonal of transition matrix
  }>
  // Transition matrix [from][to]
  transitionMatrix: number[][]
  // Summary
  dominantState:    string
  regimeSummary:    string
}

@Injectable()
export class HMMService {
  private readonly logger = new Logger(HMMService.name)

  constructor(private prisma: PrismaService) {}

  async analyze(ticker: string, lookbackDays = 252, numStates = 2): Promise<HMMResult> {
    const t = ticker.toUpperCase()
    const k = Math.min(Math.max(numStates, 2), 3)

    // Most recent N bars, oldest first
    const prices = (await this.prisma.priceHistory.findMany({
      where:   { ticker: t, interval: '1d' },
      orderBy: { date: 'desc' },
      take:    lookbackDays,
    })).reverse()

    if (prices.length < 30) {
      throw new Error(`Insufficient data for HMM (need 30+ days). Found ${prices.length}.`)
    }

    // Compute daily log returns
    const returns: number[] = []
    for (let i = 1; i < prices.length; i++) {
      returns.push(Math.log(prices[i].close / prices[i - 1].close))
    }

    const n = returns.length

    // ─── Init: k-means++ on returns to seed state params ───
    const gaussians = this.initGaussians(returns, k)
    let transMatrix  = this.initTransitionMatrix(k)

    // ─── EM (Baum-Welch): 30 iterations ───
    for (let iter = 0; iter < 30; iter++) {
      const { alpha, beta, gamma, xi, scale } = this.forward_backward(returns, gaussians, transMatrix)

      // Update emissions from gamma
      for (let s = 0; s < k; s++) {
        let wSum = 0, wMean = 0, wVar = 0
        for (let i = 0; i < n; i++) {
          wSum  += gamma[i][s]
          wMean += gamma[i][s] * returns[i]
        }
        const newMean = wMean / (wSum || 1)
        for (let i = 0; i < n; i++) {
          wVar += gamma[i][s] * (returns[i] - newMean) ** 2
        }
        gaussians[s].mean     = newMean
        gaussians[s].variance = Math.max(wVar / (wSum || 1), 1e-8)
      }

      // Update transition matrix from xi
      for (let s = 0; s < k; s++) {
        let rowSum = 0
        for (let t2 = 0; t2 < k; t2++) {
          let total = 0
          for (let i = 0; i < n - 1; i++) total += xi[i][s][t2]
          transMatrix[s][t2] = total
          rowSum += total
        }
        if (rowSum > 0) for (let t2 = 0; t2 < k; t2++) transMatrix[s][t2] /= rowSum
      }
    }

    // ─── Viterbi decode ───
    const stateSequence = this.viterbi(returns, gaussians, transMatrix)

    // ─── Assign meaningful labels (sorted by mean return) ───
    const stateOrder = this.rankStates(gaussians, k)
    const labels = k === 2 ? ['BEAR', 'BULL'] : ['BEAR', 'NEUTRAL', 'BULL']
    const labelMap: string[] = new Array(k)
    stateOrder.forEach((originalState, rank) => { labelMap[originalState] = labels[rank] })

    const currentState = stateSequence[stateSequence.length - 1]
    const currentLabel = labelMap[currentState]

    // Forward probability for last state (from last alpha column)
    const { alpha: alphaFinal } = this.forward_backward(returns, gaussians, transMatrix)
    const lastAlpha = alphaFinal[n - 1]
    const alphaSum  = lastAlpha.reduce((s, v) => s + v, 0)
    const currentStateProb = alphaSum > 0 ? lastAlpha[currentState] / alphaSum : 1 / k

    // Count state occupancy
    const occupancy = new Array(k).fill(0)
    for (const s of stateSequence) occupancy[s]++
    const dominantStateIdx = occupancy.indexOf(Math.max(...occupancy))

    return {
      ticker: t,
      lookbackDays: n,
      numStates: k,
      stateSequence,
      currentState,
      currentLabel,
      currentStateProb,
      states: gaussians.map((g, s) => ({
        id:              s,
        label:           labelMap[s],
        meanReturn:      g.mean * 252 * 100,         // annualized %
        volatility:       Math.sqrt(g.variance * 252) * 100, // annualized %
        stayProbability: transMatrix[s][s],
      })),
      transitionMatrix: transMatrix,
      dominantState:    labelMap[dominantStateIdx],
      regimeSummary:    this.buildSummary(labelMap[currentState], transMatrix, currentState, k, labelMap),
    }
  }

  // ─── Helpers ───────────────────────────────────────────

  private initGaussians(returns: number[], k: number): GaussianParams[] {
    const sorted = [...returns].sort((a, b) => a - b)
    const n = returns.length
    return Array.from({ length: k }, (_, i) => {
      const idx  = Math.floor((i + 0.5) * (n / k))
      const mean = sorted[idx]
      return { mean, variance: 0.0001 * (i + 1) }
    })
  }

  private initTransitionMatrix(k: number): number[][] {
    const stay = 0.9
    const other = (1 - stay) / (k - 1)
    return Array.from({ length: k }, (_, i) =>
      Array.from({ length: k }, (_, j) => (i === j ? stay : other))
    )
  }

  private gaussianPdf(x: number, mean: number, variance: number): number {
    const sigma = Math.sqrt(Math.max(variance, 1e-10))
    return (1 / (sigma * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * ((x - mean) / sigma) ** 2)
  }

  private forward_backward(returns: number[], gaussians: GaussianParams[], trans: number[][]) {
    const n = returns.length
    const k = gaussians.length

    // Forward pass with scaling
    const alpha: number[][] = new Array(n).fill(null).map(() => new Array(k).fill(0))
    const scale: number[]   = new Array(n).fill(0)
    const pi = new Array(k).fill(1 / k)

    for (let s = 0; s < k; s++) alpha[0][s] = pi[s] * this.gaussianPdf(returns[0], gaussians[s].mean, gaussians[s].variance)
    scale[0] = alpha[0].reduce((s, v) => s + v, 0) || 1
    for (let s = 0; s < k; s++) alpha[0][s] /= scale[0]

    for (let i = 1; i < n; i++) {
      for (let s = 0; s < k; s++) {
        let sum = 0
        for (let prev = 0; prev < k; prev++) sum += alpha[i - 1][prev] * trans[prev][s]
        alpha[i][s] = sum * this.gaussianPdf(returns[i], gaussians[s].mean, gaussians[s].variance)
      }
      scale[i] = alpha[i].reduce((s, v) => s + v, 0) || 1
      for (let s = 0; s < k; s++) alpha[i][s] /= scale[i]
    }

    // Backward pass
    const beta: number[][] = new Array(n).fill(null).map(() => new Array(k).fill(0))
    for (let s = 0; s < k; s++) beta[n - 1][s] = 1

    for (let i = n - 2; i >= 0; i--) {
      for (let s = 0; s < k; s++) {
        let sum = 0
        for (let next = 0; next < k; next++) {
          sum += trans[s][next] * this.gaussianPdf(returns[i + 1], gaussians[next].mean, gaussians[next].variance) * beta[i + 1][next]
        }
        beta[i][s] = sum / (scale[i + 1] || 1)
      }
    }

    // Gamma: P(state at t | obs)
    const gamma: number[][] = new Array(n).fill(null).map(() => new Array(k).fill(0))
    for (let i = 0; i < n; i++) {
      let norm = 0
      for (let s = 0; s < k; s++) { gamma[i][s] = alpha[i][s] * beta[i][s]; norm += gamma[i][s] }
      if (norm > 0) for (let s = 0; s < k; s++) gamma[i][s] /= norm
    }

    // Xi: P(state at t, state at t+1 | obs)
    const xi: number[][][] = []
    for (let i = 0; i < n - 1; i++) {
      const xiT = Array.from({ length: k }, () => new Array(k).fill(0))
      let norm = 0
      for (let s = 0; s < k; s++) {
        for (let next = 0; next < k; next++) {
          xiT[s][next] = alpha[i][s] * trans[s][next] * this.gaussianPdf(returns[i + 1], gaussians[next].mean, gaussians[next].variance) * beta[i + 1][next]
          norm += xiT[s][next]
        }
      }
      if (norm > 0) for (let s = 0; s < k; s++) for (let next = 0; next < k; next++) xiT[s][next] /= norm
      xi.push(xiT)
    }

    return { alpha, beta, gamma, xi, scale }
  }

  private viterbi(returns: number[], gaussians: GaussianParams[], trans: number[][]): number[] {
    const n = returns.length
    const k = gaussians.length
    const delta: number[][] = new Array(n).fill(null).map(() => new Array(k).fill(0))
    const psi:   number[][] = new Array(n).fill(null).map(() => new Array(k).fill(0))
    const pi = new Array(k).fill(1 / k)

    for (let s = 0; s < k; s++) {
      delta[0][s] = Math.log(pi[s] + 1e-300) + Math.log(this.gaussianPdf(returns[0], gaussians[s].mean, gaussians[s].variance) + 1e-300)
    }

    for (let i = 1; i < n; i++) {
      for (let s = 0; s < k; s++) {
        let maxVal = -Infinity, maxState = 0
        for (let prev = 0; prev < k; prev++) {
          const val = delta[i - 1][prev] + Math.log(trans[prev][s] + 1e-300)
          if (val > maxVal) { maxVal = val; maxState = prev }
        }
        delta[i][s] = maxVal + Math.log(this.gaussianPdf(returns[i], gaussians[s].mean, gaussians[s].variance) + 1e-300)
        psi[i][s]   = maxState
      }
    }

    // Backtrack
    const path = new Array(n).fill(0)
    path[n - 1] = delta[n - 1].indexOf(Math.max(...delta[n - 1]))
    for (let i = n - 2; i >= 0; i--) path[i] = psi[i + 1][path[i + 1]]
    return path
  }

  private rankStates(gaussians: GaussianParams[], k: number): number[] {
    return Array.from({ length: k }, (_, i) => i)
      .sort((a, b) => gaussians[a].mean - gaussians[b].mean)
  }

  private buildSummary(currentLabel: string, trans: number[][], currentState: number, k: number, labelMap: string[]): string {
    const stayPct = (trans[currentState][currentState] * 100).toFixed(0)
    const transitions = Array.from({ length: k }, (_, s) => ({ label: labelMap[s], prob: trans[currentState][s] }))
      .filter(x => x.label !== currentLabel)
      .sort((a, b) => b.prob - a.prob)
    const topTransition = transitions[0]
    return `Currently in ${currentLabel} regime (${stayPct}% persistence). ${
      topTransition ? `${(topTransition.prob * 100).toFixed(0)}% prob of switching to ${topTransition.label}.` : ''
    }`
  }
}
