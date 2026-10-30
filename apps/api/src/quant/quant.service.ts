import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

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

    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
    const tickers = holdings.map(h => h.ticker)

    const histories = await this.prisma.priceHistory.findMany({
      where: { ticker: { in: tickers }, date: { gte: since } },
      orderBy: [{ ticker: 'asc' }, { date: 'asc' }],
    })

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

    const riskFreeRate = 0.045
    const sharpe = annualizedVol > 0 ? (annualizedReturn - riskFreeRate) / annualizedVol : 0

    const negReturns = portfolioReturns.filter(r => r < 0)
    const downsideDev = negReturns.length > 0
      ? Math.sqrt(negReturns.reduce((a, b) => a + b ** 2, 0) / negReturns.length) * Math.sqrt(252)
      : 0.01
    const sortino = (annualizedReturn - riskFreeRate) / downsideDev

    const sorted = [...portfolioReturns].sort((a, b) => a - b)
    const var95 = sorted[Math.floor(sorted.length * 0.05)] * 100
    const var99 = sorted[Math.floor(sorted.length * 0.01)] * 100

    let peak = 1, maxDD = 0, cumulative = 1
    for (const r of portfolioReturns) {
      cumulative *= (1 + r)
      if (cumulative > peak) peak = cumulative
      const dd = (peak - cumulative) / peak
      if (dd > maxDD) maxDD = dd
    }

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
      beta: 1.0,
      volatility: Number((annualizedVol * 100).toFixed(2)),
      holdings: holdingMetrics,
    }
  }

  async getCorrelationMatrix(tickers: string[]): Promise<CorrelationMatrix> {
    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
    const histories = await this.prisma.priceHistory.findMany({
      where: { ticker: { in: tickers }, date: { gte: since } },
      orderBy: [{ ticker: 'asc' }, { date: 'asc' }],
    })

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

    const matrix: Record<string, Record<string, number>> = {}
    for (const t1 of tickers) {
      matrix[t1] = {}
      for (const t2 of tickers) {
        if (t1 === t2) { matrix[t1][t2] = 1.0; continue }
        const r1 = returnsByTicker[t1] || []
        const r2 = returnsByTicker[t2] || []
        const len = Math.min(r1.length, r2.length)
        matrix[t1][t2] = len < 5 ? 0 : pearsonCorrelation(r1.slice(0, len), r2.slice(0, len))
      }
    }
    return { tickers, matrix }
  }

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

    const recentReturns = returns.slice(-20)
    const vol = Math.sqrt(recentReturns.reduce((a, b) => a + b ** 2, 0) / recentReturns.length) * Math.sqrt(252)
    const sma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20
    const sma50 = closes.slice(-50).reduce((a, b) => a + b, 0) / Math.min(50, closes.length)
    const trend = (sma20 - sma50) / sma50

    let regime = 'transitioning', description = 'Mixed signals', confidence = 0.4
    if (vol > 0.35) { regime = 'crisis'; description = 'Extreme volatility. Risk-off.'; confidence = Math.min(vol / 0.5, 1) }
    else if (vol > 0.25 && trend < -0.03) { regime = 'bear'; description = 'Bearish volatility.'; confidence = Math.min(vol / 0.3, 1) }
    else if (trend > 0.03 && vol < 0.2) { regime = 'bull'; description = 'Strong uptrend.'; confidence = Math.min(trend / 0.05, 1) }
    else if (Math.abs(trend) < 0.02 && vol < 0.15) { regime = 'sideways'; description = 'Range-bound.'; confidence = 0.7 }

    return { regime, confidence, volatility: Number((vol * 100).toFixed(1)), trend: Number((trend * 100).toFixed(2)), description }
  }

  async getGarchVolatility(ticker: string): Promise<GarchResult> {
    // Most recent N bars, oldest first
    const history = (await this.prisma.priceHistory.findMany({
      where: { ticker, interval: '1d' },
      orderBy: { date: 'desc' },
      take: 252,
    })).reverse()
    if (history.length < 30) throw new Error(`Insufficient data for GARCH for ${ticker}`)
    const prices = history.map(h => Number(h.close))
    const returns = []
    for (let i = 1; i < prices.length; i++) returns.push((prices[i] - prices[i - 1]) / prices[i - 1])

    const omega = 0.000002, alpha = 0.10, beta = 0.85
    let currentVar = returns.slice(0, 20).reduce((a, b) => a + b ** 2, 0) / 20
    const variances = [currentVar]
    for (const ret of returns) {
      currentVar = omega + alpha * (ret ** 2) + beta * currentVar
      variances.push(currentVar)
    }
    const latestVol = Math.sqrt(variances[variances.length - 1]) * Math.sqrt(252)
    const avgVol = Math.sqrt(variances.reduce((a, b) => a + b, 0) / variances.length) * Math.sqrt(252)

    return {
      ticker,
      annualizedVol: Number((latestVol * 100).toFixed(2)),
      longRunVol: Number((avgVol * 100).toFixed(2)),
      regime: latestVol > avgVol * 1.2 ? 'HIGH' : latestVol < avgVol * 0.8 ? 'LOW' : 'NORMAL',
      forecastNextDay: Number((Math.sqrt(omega + alpha * (returns[returns.length - 1] ** 2) + beta * (variances[variances.length - 1])) * Math.sqrt(252) * 100).toFixed(2))
    }
  }

  async getKalmanTrend(ticker: string): Promise<KalmanResult> {
    // Most recent N bars, oldest first
    const history = (await this.prisma.priceHistory.findMany({
      where: { ticker, interval: '1d' },
      orderBy: { date: 'desc' },
      take: 100,
    })).reverse()
    if (history.length < 10) throw new Error(`Insufficient data for Kalman filter for ${ticker}`)
    const observations = history.map(h => Number(h.close))
    let x = observations[0], p = 1.0
    const q = 0.01, r = 0.1, estimates = []
    for (const z of observations) {
      p = p + q
      const k = p / (p + r)
      x = x + k * (z - x)
      p = (1 - k) * p
      estimates.push(x)
    }
    const velocity = (estimates[estimates.length - 1] - estimates[estimates.length - 5]) / 5
    return {
      ticker,
      filteredPrice: Number(x.toFixed(2)),
      lastPrice: Number(observations[observations.length - 1].toFixed(2)),
      trend: velocity > 0 ? 'BULLISH' : 'BEARISH',
      velocity: Number(velocity.toFixed(4)),
      signalToNoise: Number((Math.abs(velocity) / r).toFixed(2))
    }
  }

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

    const comparison = factors.map(f => ({
      ...f,
      preferred: f.t1 != null && f.t2 != null
        ? (f.name === 'P/E Ratio'
          ? (f.t1 < f.t2 ? ticker1 : ticker2)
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
  const n = x.length, meanX = x.reduce((a, b) => a + b, 0) / n, meanY = y.reduce((a, b) => a + b, 0) / n
  let num = 0, denX = 0, denY = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX, dy = y[i] - meanY
    num += dx * dy; denX += dx * dx; denY += dy * dy
  }
  const den = Math.sqrt(denX * denY)
  return den === 0 ? 0 : Number((num / den).toFixed(3))
}

export interface RiskMetrics {
  sharpe: number; sortino: number; var95: number; var99: number; maxDrawdown: number; beta: number; volatility: number
  holdings: { ticker: string; weight: number; annualizedReturn: number; volatility: number; sharpe: number }[]
}
export interface CorrelationMatrix { tickers: string[]; matrix: Record<string, Record<string, number>> }
export interface RegimeData { regime: string; confidence: number; volatility: number; trend: number; description: string }
export interface GarchResult { ticker: string; annualizedVol: number; longRunVol: number; regime: string; forecastNextDay: number }
export interface KalmanResult { ticker: string; filteredPrice: number; lastPrice: number; trend: string; velocity: number; signalToNoise: number }
export interface RelativeValue {
  ticker1: string
  ticker2: string
  factors: { name: string; t1: number | null; t2: number | null; preferred: string | null }[]
  verdict: string
  verdictScore: string
}
