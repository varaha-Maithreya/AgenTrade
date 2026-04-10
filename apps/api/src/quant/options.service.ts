import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

// ── Standard Normal CDF (Abramowitz & Stegun approximation) ──
function normalCDF(x: number): number {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911
  const sign = x < 0 ? -1 : 1
  x = Math.abs(x) / Math.sqrt(2)
  const t = 1.0 / (1.0 + p * x)
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x)
  return 0.5 * (1.0 + sign * y)
}

// ── Standard Normal PDF ──
function normalPDF(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)
}

// ── Black-Scholes core calculation ──
function blackScholesCore(
  spot: number,
  strike: number,
  timeToExpiry: number,
  riskFreeRate: number,
  volatility: number,
  optionType: 'call' | 'put',
) {
  const sqrtT = Math.sqrt(timeToExpiry)
  const d1 = (Math.log(spot / strike) + (riskFreeRate + 0.5 * volatility ** 2) * timeToExpiry) / (volatility * sqrtT)
  const d2 = d1 - volatility * sqrtT
  const discount = Math.exp(-riskFreeRate * timeToExpiry)

  const nd1 = normalCDF(d1)
  const nd2 = normalCDF(d2)
  const nmd1 = normalCDF(-d1)
  const nmd2 = normalCDF(-d2)

  const price = optionType === 'call'
    ? spot * nd1 - strike * discount * nd2
    : strike * discount * nmd2 - spot * nmd1

  // Greeks
  const delta = optionType === 'call' ? nd1 : -nmd1
  const gamma = normalPDF(d1) / (spot * volatility * sqrtT)
  const theta = (-(spot * normalPDF(d1) * volatility) / (2 * sqrtT)
    - (optionType === 'call'
      ? riskFreeRate * strike * discount * nd2
      : -riskFreeRate * strike * discount * nmd2)) / 365
  const vega = spot * normalPDF(d1) * sqrtT / 100
  const rho = (optionType === 'call'
    ? strike * timeToExpiry * discount * nd2
    : -strike * timeToExpiry * discount * nmd2) / 100

  return { price, delta, gamma, theta, vega, rho, d1, d2 }
}

@Injectable()
export class OptionsPricingService {
  private readonly logger = new Logger(OptionsPricingService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * Standard Black-Scholes option pricing with Greeks.
   *
   * Formula:
   *   d1 = (ln(S/K) + (r + σ²/2) * T) / (σ * √T)
   *   d2 = d1 - σ * √T
   *   Call = S * N(d1) - K * e^(-rT) * N(d2)
   *   Put  = K * e^(-rT) * N(-d2) - S * N(-d1)
   */
  blackScholes(params: BlackScholesParams): BlackScholesResult {
    const { spot, strike, timeToExpiry, riskFreeRate, volatility, optionType } = params

    if (spot <= 0 || strike <= 0 || timeToExpiry <= 0 || volatility <= 0) {
      throw new Error('Invalid parameters: spot, strike, timeToExpiry, and volatility must be positive')
    }

    const result = blackScholesCore(spot, strike, timeToExpiry, riskFreeRate, volatility, optionType)

    // Intrinsic value
    const intrinsic = optionType === 'call'
      ? Math.max(0, spot - strike)
      : Math.max(0, strike - spot)
    const timeValue = result.price - intrinsic

    return {
      optionType,
      spot,
      strike,
      timeToExpiry,
      riskFreeRate,
      volatility,
      price: Number(result.price.toFixed(4)),
      intrinsicValue: Number(intrinsic.toFixed(4)),
      timeValue: Number(timeValue.toFixed(4)),
      greeks: {
        delta: Number(result.delta.toFixed(6)),
        gamma: Number(result.gamma.toFixed(6)),
        theta: Number(result.theta.toFixed(6)),
        vega: Number(result.vega.toFixed(6)),
        rho: Number(result.rho.toFixed(6)),
      },
      d1: Number(result.d1.toFixed(6)),
      d2: Number(result.d2.toFixed(6)),
    }
  }

  /**
   * Implied volatility via Newton-Raphson method.
   *
   * Iteratively solves: BS_price(σ) = market_price
   * Update: σ_new = σ_old - (BS_price(σ_old) - market_price) / vega
   */
  impliedVolatility(params: ImpliedVolParams): ImpliedVolResult {
    const { spot, strike, timeToExpiry, riskFreeRate, marketPrice, optionType } = params

    if (marketPrice <= 0) {
      throw new Error('Market price must be positive')
    }

    // No-arbitrage bounds check
    const intrinsic = optionType === 'call'
      ? Math.max(0, spot - strike * Math.exp(-riskFreeRate * timeToExpiry))
      : Math.max(0, strike * Math.exp(-riskFreeRate * timeToExpiry) - spot)

    if (marketPrice < intrinsic - 0.01) {
      throw new Error('Market price below intrinsic value — no valid IV')
    }

    let vol = 0.3 // initial guess
    const maxIter = 100
    const tol = 1e-6

    for (let i = 0; i < maxIter; i++) {
      const result = blackScholesCore(spot, strike, timeToExpiry, riskFreeRate, vol, optionType)
      const diff = result.price - marketPrice

      if (Math.abs(diff) < tol) {
        return {
          impliedVolatility: Number(vol.toFixed(6)),
          iterations: i + 1,
          converged: true,
          marketPrice,
          modelPrice: Number(result.price.toFixed(4)),
        }
      }

      if (Math.abs(result.vega) < 1e-10) {
        // Vega too small — try bisection fallback
        return this.bisectionIV(spot, strike, timeToExpiry, riskFreeRate, marketPrice, optionType, i + 1)
      }

      vol = vol - diff / result.vega
      vol = Math.max(0.001, Math.min(vol, 5.0)) // clamp to reasonable range
    }

    // Did not converge
    return {
      impliedVolatility: Number(vol.toFixed(6)),
      iterations: maxIter,
      converged: false,
      marketPrice,
      modelPrice: Number(
        blackScholesCore(spot, strike, timeToExpiry, riskFreeRate, vol, optionType).price.toFixed(4),
      ),
    }
  }

  /**
   * Bisection fallback for implied volatility when Newton-Raphson fails.
   */
  private bisectionIV(
    spot: number,
    strike: number,
    timeToExpiry: number,
    riskFreeRate: number,
    marketPrice: number,
    optionType: 'call' | 'put',
    iterationsUsed: number,
  ): ImpliedVolResult {
    let lo = 0.001
    let hi = 5.0
    const tol = 1e-6
    const maxIter = 100

    for (let i = 0; i < maxIter; i++) {
      const mid = (lo + hi) / 2
      const price = blackScholesCore(spot, strike, timeToExpiry, riskFreeRate, mid, optionType).price
      const diff = price - marketPrice

      if (Math.abs(diff) < tol) {
        return {
          impliedVolatility: Number(mid.toFixed(6)),
          iterations: iterationsUsed + i + 1,
          converged: true,
          marketPrice,
          modelPrice: Number(price.toFixed(4)),
        }
      }

      if (diff > 0) {
        hi = mid
      } else {
        lo = mid
      }
    }

    return {
      impliedVolatility: Number(((lo + hi) / 2).toFixed(6)),
      iterations: iterationsUsed + maxIter,
      converged: false,
      marketPrice,
      modelPrice: Number(
        blackScholesCore(
          spot, strike, timeToExpiry, riskFreeRate, (lo + hi) / 2, optionType,
        ).price.toFixed(4),
      ),
    }
  }

  /**
   * Build a theoretical option chain for given strikes and expiries.
   *
   * Generates call and put prices with Greeks for each strike/expiry combination.
   */
  buildOptionChain(params: OptionChainParams): OptionChainResult {
    const { spot, volatility, daysToExpiry, strikes, riskFreeRate = 0.045 } = params

    const chains: OptionChainExpiry[] = []

    for (const days of daysToExpiry) {
      const T = days / 365
      const legs: OptionLeg[] = []

      for (const strike of strikes) {
        const callResult = blackScholesCore(spot, strike, T, riskFreeRate, volatility, 'call')
        const putResult = blackScholesCore(spot, strike, T, riskFreeRate, volatility, 'put')

        const moneyness = (spot / strike - 1) * 100

        legs.push({
          strike,
          moneyness: Number(moneyness.toFixed(2)),
          call: {
            price: Number(callResult.price.toFixed(4)),
            delta: Number(callResult.delta.toFixed(6)),
            gamma: Number(callResult.gamma.toFixed(6)),
            theta: Number(callResult.theta.toFixed(6)),
            vega: Number(callResult.vega.toFixed(6)),
            rho: Number(callResult.rho.toFixed(6)),
            intrinsicValue: Number(Math.max(0, spot - strike).toFixed(4)),
            timeValue: Number((callResult.price - Math.max(0, spot - strike)).toFixed(4)),
          },
          put: {
            price: Number(putResult.price.toFixed(4)),
            delta: Number(putResult.delta.toFixed(6)),
            gamma: Number(putResult.gamma.toFixed(6)),
            theta: Number(putResult.theta.toFixed(6)),
            vega: Number(putResult.vega.toFixed(6)),
            rho: Number(putResult.rho.toFixed(6)),
            intrinsicValue: Number(Math.max(0, strike - spot).toFixed(4)),
            timeValue: Number((putResult.price - Math.max(0, strike - spot)).toFixed(4)),
          },
        })
      }

      chains.push({
        daysToExpiry: days,
        yearsToExpiry: Number(T.toFixed(4)),
        legs,
      })
    }

    return {
      spot,
      volatility,
      riskFreeRate,
      chains,
    }
  }
}

// ── Types ──

interface BlackScholesParams {
  spot: number
  strike: number
  timeToExpiry: number
  riskFreeRate: number
  volatility: number
  optionType: 'call' | 'put'
}

export interface BlackScholesResult {
  optionType: 'call' | 'put'
  spot: number
  strike: number
  timeToExpiry: number
  riskFreeRate: number
  volatility: number
  price: number
  intrinsicValue: number
  timeValue: number
  greeks: {
    delta: number
    gamma: number
    theta: number
    vega: number
    rho: number
  }
  d1: number
  d2: number
}

interface ImpliedVolParams {
  spot: number
  strike: number
  timeToExpiry: number
  riskFreeRate: number
  marketPrice: number
  optionType: 'call' | 'put'
}

export interface ImpliedVolResult {
  impliedVolatility: number
  iterations: number
  converged: boolean
  marketPrice: number
  modelPrice: number
}

interface OptionChainParams {
  spot: number
  volatility: number
  daysToExpiry: number[]
  strikes: number[]
  riskFreeRate?: number
}

interface OptionLeg {
  strike: number
  moneyness: number
  call: {
    price: number
    delta: number
    gamma: number
    theta: number
    vega: number
    rho: number
    intrinsicValue: number
    timeValue: number
  }
  put: {
    price: number
    delta: number
    gamma: number
    theta: number
    vega: number
    rho: number
    intrinsicValue: number
    timeValue: number
  }
}

interface OptionChainExpiry {
  daysToExpiry: number
  yearsToExpiry: number
  legs: OptionLeg[]
}

export interface OptionChainResult {
  spot: number
  volatility: number
  riskFreeRate: number
  chains: OptionChainExpiry[]
}
