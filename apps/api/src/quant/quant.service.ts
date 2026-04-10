import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Advanced quantitative analysis:
 * - Portfolio risk metrics (Sharpe, Sortino, VaR, max drawdown)
 * - Correlation matrix across holdings
 * - Regime detection (bull/bear/sideways)
 * - Relative value comparison
 */
@Injectable()
export class QuantService {
  private readonly logger = new Logger(QuantService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * Compute portfolio risk metrics from price history.
   */
  async getPortfolioRisk(): Promise<RiskMetrics> {
    const holdings = await this.prisma.portfolioHolding.findMany({
      include: { company: true },
    })

    if (!holdings.length) {
      return { sharpe: 0, sortino: 0, var95: 0, var99: 0, maxDrawdown: 0, beta: 0, volatility: 0, holdings: [] }
    }

    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000) // 60 days
    const tickers = holdings.map(h => h.ticker)

    const histories = await this.prisma.priceHistory.findMany({
      where: { ticker: { in: tickers }, date: { gte: since } },
      orderBy: [{ ticker: 'asc' }, { date: 'asc' }],
    })

    // Group by ticker
    const byTicker: Record<string, number[]> = {}
    for (const h of histories) {
      if (!byTicker[h.ticker]) byTicker[h.ticker] = []
      byTicker[h.ticker].push(Number(h.close))
    }

    // Compute daily returns per ticker
    const returnsByTicker: Record<string, number[]> = {}
    for (const [ticker, prices] of Object.entries(byTicker)) {
      returnsByTicker[ticker] = []
      for (let i = 1; i < prices.length; i++) {
        returnsByTicker[ticker].push((prices[i] - prices[i - 1]) / prices[i - 1])
      }
    }

    // Portfolio-weighted returns
    const weightMap = Object.fromEntries(holdings.map(h => [h.ticker, Number(h.weight)]))
    const minLen = Math.min(...Object.values(returnsByTicker).map(r => r.length))
    if (minLen < 5) {
      return { sharpe: 0, sortino: 0, var95: 0, var99: 0, maxDrawdown: 0, beta: 0, volatility: 0, holdings: [] }
    }

    const portfolioReturns: number[] = []
    for (let i = 0; i < minLen; i++) {
      let dayReturn = 0
      for (const ticker of tickers) {
        const weight = weightMap[ticker] || 0
        const ret = returnsByTicker[ticker]?.[i] || 0
        dayReturn += weight * ret
      }
      portfolioReturns.push(dayReturn)
    }

    const mean = portfolioReturns.reduce((a, b) => a + b, 0) / portfolioReturns.length
    const variance = portfolioReturns.reduce((a, b) => a + (b - mean) ** 2, 0) / portfolioReturns.length
    const stdDev = Math.sqrt(variance)
    const annualizedReturn = mean * 252
    const annualizedVol = stdDev * Math.sqrt(252)

    // Sharpe ratio (risk-free rate ~4.5%)
    const riskFreeRate = 0.045
    const sharpe = annualizedVol > 0 ? (annualizedReturn - riskFreeRate) / annualizedVol : 0

    // Sortino ratio (downside deviation)
    const negReturns = portfolioReturns.filter(r => r < 0)
    const downsideDev = negReturns.length > 0
      ? Math.sqrt(negReturns.reduce((a, b) => a + b ** 2, 0) / negReturns.length) * Math.sqrt(252)
      : 0.01
    const sortino = (annualizedReturn - riskFreeRate) / downsideDev

    // VaR (parametric) at 95% and 99%
    const sorted = [...portfolioReturns].sort((a, b) => a - b)
    const var95 = sorted[Math.floor(sorted.length * 0.05)] * 100
    const var99 = sorted[Math.floor(sorted.length * 0.01)] * 100

    // Max drawdown
    let peak = 1
    let maxDD = 0
    let cumulative = 1
    for (const r of portfolioReturns) {
      cumulative *= (1 + r)
      if (cumulative > peak) peak = cumulative
      const dd = (peak - cumulative) / peak
      if (dd > maxDD) maxDD = dd
    }

    // Per-ticker metrics
    const holdingMetrics = tickers.map(ticker => {
      const returns = returnsByTicker[ticker] || []
      const m = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0
      const v = returns.length > 0 ? Math.sqrt(returns.reduce((a, b) => a + (b - m) ** 2, 0) / returns.length) * Math.sqrt(252) : 0
      return {
        ticker,
        weight: weightMap[ticker] || 0,
        annualizedReturn: m * 252,
        volatility: v,
        sharpe: v > 0 ? (m * 252 - riskFreeRate) / v : 0,
      }
    })

    return {
      sharpe: Number(sharpe.toFixed(3)),
      sortino: Number(sortino.toFixed(3)),
      var95: Number(var95.toFixed(2)),
      var99: Number(var99.toFixed(2)),
      maxDrawdown: Number((maxDD * 100).toFixed(2)),
      beta: 1.0, // Could compute vs SPY if available
      volatility: Number((annualizedVol * 100).toFixed(2)),
      holdings: holdingMetrics,
    }
  }

  /**
   * Correlation matrix between tickers.
   */
  async getCorrelationMatrix(tickers: string[]): Promise<CorrelationMatrix> {
    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)

    const histories = await this.prisma.priceHistory.findMany({
      where: { ticker: { in: tickers }, date: { gte: since } },
      orderBy: [{ ticker: 'asc' }, { date: 'asc' }],
    })

    // Group + compute returns
    const byTicker: Record<string, number[]> = {}
    for (const h of histories) {
      if (!byTicker[h.ticker]) byTicker[h.ticker] = []
      byTicker[h.ticker].push(Number(h.close))
    }

    const returnsByTicker: Record<string, number[]> = {}
    for (const [ticker, prices] of Object.entries(byTicker)) {
      returnsByTicker[ticker] = []
      for (let i = 1; i < prices.length; i++) {
        returnsByTicker[ticker].push((prices[i] - prices[i - 1]) / prices[i - 1])
      }
    }

    // Compute pairwise correlations
    const matrix: Record<string, Record<string, number>> = {}

    for (const t1 of tickers) {
      matrix[t1] = {}
      for (const t2 of tickers) {
        if (t1 === t2) {
          matrix[t1][t2] = 1.0
          continue
        }
        const r1 = returnsByTicker[t1] || []
        const r2 = returnsByTicker[t2] || []
        const len = Math.min(r1.length, r2.length)
        if (len < 5) {
          matrix[t1][t2] = 0
          continue
        }
        matrix[t1][t2] = pearsonCorrelation(r1.slice(0, len), r2.slice(0, len))
      }
    }

    return { tickers, matrix }
  }

  /**
   * Detect market regime based on recent price data.
   * Uses volatility clustering and trend direction.
   */
  async detectRegime(ticker: string): Promise<RegimeData> {
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
    const history = await this.prisma.priceHistory.findMany({
      where: { ticker, date: { gte: since } },
      orderBy: { date: 'asc' },
    })

    if (history.length < 20) {
      return { regime: 'unknown', confidence: 0, volatility: 0, trend: 0, description: 'Insufficient data' }
    }

    const closes = history.map(h => Number(h.close))
    const returns: number[] = []
    for (let i = 1; i < closes.length; i++) {
      returns.push((closes[i] - closes[i - 1]) / closes[i - 1])
    }

    // 20-day rolling volatility
    const recentReturns = returns.slice(-20)
    const vol = Math.sqrt(recentReturns.reduce((a, b) => a + b ** 2, 0) / recentReturns.length) * Math.sqrt(252)

    // Trend: 20-day vs 50-day SMA
    const sma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20
    const sma50 = closes.slice(-50).reduce((a, b) => a + b, 0) / Math.min(50, closes.length)
    const trend = (sma20 - sma50) / sma50

    // Regime classification
    let regime: string
    let description: string
    let confidence: number

    if (vol > 0.35) {
      regime = 'crisis'
      description = 'Extreme volatility. Risk-off environment. Reduce positions.'
      confidence = Math.min(vol / 0.5, 1)
    } else if (vol > 0.25 && trend < -0.03) {
      regime = 'bear'
      description = 'High volatility with downtrend. Favor defensive sectors and hedging.'
      confidence = Math.min(vol / 0.3 * Math.abs(trend) / 0.05, 1)
    } else if (trend > 0.03 && vol < 0.2) {
      regime = 'bull'
      description = 'Strong uptrend with low volatility. Favor momentum and growth.'
      confidence = Math.min(trend / 0.05, 1)
    } else if (Math.abs(trend) < 0.02 && vol < 0.15) {
      regime = 'sideways'
      description = 'Range-bound. Mean reversion strategies preferred.'
      confidence = 0.7
    } else {
      regime = 'transitioning'
      description = 'Mixed signals. Wait for clearer direction before committing.'
      confidence = 0.4
    }

    return {
      regime,
      confidence: Number(confidence.toFixed(2)),
      volatility: Number((vol * 100).toFixed(1)),
      trend: Number((trend * 100).toFixed(2)),
      description,
    }
  }

  /**
   * Relative value: compare two tickers side-by-side.
   */
  async compareRelativeValue(ticker1: string, ticker2: string): Promise<RelativeValue> {
    const [mf1, mf2, tech1, tech2, fund1, fund2] = await Promise.all([
      this.prisma.multiFactorScore.findFirst({ where: { ticker: ticker1 }, orderBy: { computedAt: 'desc' } }),
      this.prisma.multiFactorScore.findFirst({ where: { ticker: ticker2 }, orderBy: { computedAt: 'desc' } }),
      this.prisma.technicalAnalysis.findFirst({ where: { ticker: ticker1 }, orderBy: { computedAt: 'desc' } }),
      this.prisma.technicalAnalysis.findFirst({ where: { ticker: ticker2 }, orderBy: { computedAt: 'desc' } }),
      this.prisma.fundamentalData.findFirst({ where: { ticker: ticker1 }, orderBy: { fetchedAt: 'desc' } }),
      this.prisma.fundamentalData.findFirst({ where: { ticker: ticker2 }, orderBy: { fetchedAt: 'desc' } }),
    ])

    const factors = [
      { name: 'Multi-Factor', t1: mf1 ? Number(mf1.finalScore) : null, t2: mf2 ? Number(mf2.finalScore) : null },
      { name: 'Technical', t1: tech1 ? Number(tech1.technicalScore) : null, t2: tech2 ? Number(tech2.technicalScore) : null },
      { name: 'Valuation', t1: fund1 ? Number(fund1.valuationScore) : null, t2: fund2 ? Number(fund2.valuationScore) : null },
      { name: 'P/E Ratio', t1: fund1 ? Number(fund1.peRatio) : null, t2: fund2 ? Number(fund2.peRatio) : null },
      { name: 'Rev Growth', t1: fund1 ? Number(fund1.revenueGrowthYoy) : null, t2: fund2 ? Number(fund2.revenueGrowthYoy) : null },
    ]

    // Determine which is preferred per factor
    const comparison = factors.map(f => ({
      ...f,
      preferred: f.t1 != null && f.t2 != null
        ? (f.name === 'P/E Ratio'
          ? (f.t1 < f.t2 ? ticker1 : ticker2) // lower P/E preferred
          : (f.t1 > f.t2 ? ticker1 : ticker2))
        : null,
    }))

    const wins1 = comparison.filter(c => c.preferred === ticker1).length
    const wins2 = comparison.filter(c => c.preferred === ticker2).length

    return {
      ticker1,
      ticker2,
      factors: comparison,
      verdict: wins1 > wins2 ? ticker1 : wins2 > wins1 ? ticker2 : 'tie',
      verdictScore: `${wins1}-${wins2}`,
    }
  }
}

function pearsonCorrelation(x: number[], y: number[]): number {
  const n = x.length
  const meanX = x.reduce((a, b) => a + b, 0) / n
  const meanY = y.reduce((a, b) => a + b, 0) / n

  let num = 0, denX = 0, denY = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX
    const dy = y[i] - meanY
    num += dx * dy
    denX += dx * dx
    denY += dy * dy
  }
  const den = Math.sqrt(denX * denY)
  return den === 0 ? 0 : Number((num / den).toFixed(3))
}

// ── Types ──
export interface RiskMetrics {
  sharpe: number
  sortino: number
  var95: number
  var99: number
  maxDrawdown: number
  beta: number
  volatility: number
  holdings: { ticker: string; weight: number; annualizedReturn: number; volatility: number; sharpe: number }[]
}

export interface CorrelationMatrix {
  tickers: string[]
  matrix: Record<string, Record<string, number>>
}

export interface RegimeData {
  regime: string
  confidence: number
  volatility: number
  trend: number
  description: string
}

export interface RelativeValue {
  ticker1: string
  ticker2: string
  factors: { name: string; t1: number | null; t2: number | null; preferred: string | null }[]
  verdict: string
  verdictScore: string
}
