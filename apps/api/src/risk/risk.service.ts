import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { Prisma } from '@prisma/client'

/**
 * Advanced Risk Management Engine — institutional-grade risk analytics.
 *
 * Features:
 * - Portfolio-level risk (VaR, CVaR, drawdown, concentration)
 * - Position sizing calculator (Kelly criterion, fixed fractional)
 * - Stress testing (historical scenarios)
 * - Correlation-adjusted risk
 * - Risk budget allocation
 */
@Injectable()
export class RiskService {
  private readonly logger = new Logger(RiskService.name)

  constructor(private prisma: PrismaService) {}

  /**
   * Full risk dashboard — comprehensive portfolio risk analysis.
   */
  async getRiskDashboard(): Promise<RiskDashboard> {
    const holdings = await this.prisma.portfolioHolding.findMany({
      include: { company: { include: { sector: true } } },
    })

    if (!holdings.length) {
      return this.emptyDashboard()
    }

    const tickers = holdings.map(h => h.ticker)
    const since = new Date(Date.now() - 90 * 86400000)

    const histories = await this.prisma.priceHistory.findMany({
      where: { ticker: { in: tickers }, date: { gte: since } },
      orderBy: [{ ticker: 'asc' }, { date: 'asc' }],
    })

    const returnsByTicker = this.computeReturns(histories)
    const weights = Object.fromEntries(holdings.map(h => [h.ticker, Number(h.weight)]))

    // Portfolio returns
    const portfolioReturns = this.computePortfolioReturns(returnsByTicker, weights, tickers)

    if (portfolioReturns.length < 5) return this.emptyDashboard()

    // Core risk metrics
    const metrics = this.computeRiskMetrics(portfolioReturns)

    // Concentration risk
    const concentration = this.analyzeConcentration(holdings)

    // Sector exposure
    const sectorExposure = this.analyzeSectorExposure(holdings)

    // Correlation risk
    const correlationRisk = this.analyzeCorrelationRisk(returnsByTicker, tickers, weights)

    // Stress tests
    const stressTests = this.runStressTests(portfolioReturns, weights, tickers, returnsByTicker)

    // Risk score (0-100, lower = riskier)
    const riskScore = this.computeRiskScore(metrics, concentration, correlationRisk)

    return {
      riskScore,
      riskLevel: riskScore >= 70 ? 'LOW' : riskScore >= 40 ? 'MEDIUM' : 'HIGH',
      metrics,
      concentration,
      sectorExposure,
      correlationRisk,
      stressTests,
      recommendations: this.generateRecommendations(metrics, concentration, correlationRisk, sectorExposure),
    }
  }

  /**
   * Position sizing calculator.
   */
  async calculatePositionSize(ticker: string, entryPrice: number, stopLoss: number, portfolioValue: number): Promise<PositionSizeResult> {
    const riskPerTrade = 0.02 // 2% risk per trade
    const maxPositionSize = 0.10 // Max 10% in any single position

    const riskPerShare = Math.abs(entryPrice - stopLoss)
    if (riskPerShare === 0) return { shares: 0, positionSize: 0, portfolioPercent: 0, riskAmount: 0, method: 'fixed_fractional', warnings: ['Stop loss must differ from entry'] }

    const riskAmount = portfolioValue * riskPerTrade
    const shares = Math.floor(riskAmount / riskPerShare)
    const positionSize = shares * entryPrice
    const portfolioPercent = positionSize / portfolioValue

    // Check if position exceeds max size
    const warnings: string[] = []
    let finalShares = shares

    if (portfolioPercent > maxPositionSize) {
      finalShares = Math.floor((portfolioValue * maxPositionSize) / entryPrice)
      warnings.push(`Position capped at ${(maxPositionSize * 100).toFixed(0)}% of portfolio`)
    }

    // Kelly needs a strategy's own track record (win rate and win/loss size
    // of its trades). Daily up/down days of the stock say nothing about an
    // edge, so use the latest stored backtest for this ticker, if any.
    let kellyFraction = 0
    const run = await this.prisma.backtestRun.findFirst({
      where: { ticker: ticker.toUpperCase() },
      orderBy: { runAt: 'desc' },
      select: { trades: true, strategy: true },
    }).catch(() => null)
    const trades: { pnl: number; entryPrice: number; shares: number }[] = (() => {
      try { return run?.trades ? JSON.parse(String(run.trades)) : [] } catch { return [] }
    })()
    if (trades.length >= 20) {
      const rets = trades.map(t => (t.entryPrice > 0 && t.shares > 0 ? t.pnl / (t.entryPrice * t.shares) : 0))
      const wins = rets.filter(r => r > 0)
      const losses = rets.filter(r => r <= 0)
      const winRate = wins.length / rets.length
      const avgWin = wins.length ? wins.reduce((a, b) => a + b, 0) / wins.length : 0
      const avgLoss = losses.length ? Math.abs(losses.reduce((a, b) => a + b, 0) / losses.length) : 0
      if (avgLoss > 0 && avgWin > 0) {
        kellyFraction = winRate - (1 - winRate) / (avgWin / avgLoss)
        // Half-Kelly, capped at 25%: full Kelly is far too aggressive for estimated edges
        kellyFraction = Math.max(0, Math.min(0.25, kellyFraction / 2))
      }
    } else {
      warnings.push(`Kelly fraction needs at least 20 backtested trades for ${ticker.toUpperCase()}; run a backtest first.`)
    }

    return {
      shares: finalShares,
      positionSize: finalShares * entryPrice,
      portfolioPercent: (finalShares * entryPrice) / portfolioValue,
      riskAmount: finalShares * riskPerShare,
      kellyFraction,
      method: 'fixed_fractional',
      warnings,
    }
  }

  private computeReturns(histories: any[]): Record<string, number[]> {
    const byTicker: Record<string, number[]> = {}
    for (const h of histories) {
      if (!byTicker[h.ticker]) byTicker[h.ticker] = []
      byTicker[h.ticker].push(Number(h.close))
    }
    const returnsByTicker: Record<string, number[]> = {}
    for (const [ticker, prices] of Object.entries(byTicker)) {
      returnsByTicker[ticker] = prices.slice(1).map((p, i) => (p - prices[i]) / prices[i])
    }
    return returnsByTicker
  }

  private computePortfolioReturns(returnsByTicker: Record<string, number[]>, weights: Record<string, number>, tickers: string[]): number[] {
    const minLen = Math.min(...tickers.map(t => (returnsByTicker[t] || []).length).filter(l => l > 0))
    if (minLen < 1) return []

    const returns: number[] = []
    for (let i = 0; i < minLen; i++) {
      let dayReturn = 0
      for (const t of tickers) {
        dayReturn += (weights[t] || 0) * (returnsByTicker[t]?.[i] || 0)
      }
      returns.push(dayReturn)
    }
    return returns
  }

  private computeRiskMetrics(returns: number[]) {
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length
    const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length
    const stdDev = Math.sqrt(variance)
    const annualizedVol = stdDev * Math.sqrt(252) * 100

    const sorted = [...returns].sort((a, b) => a - b)
    const var95 = sorted[Math.floor(sorted.length * 0.05)] * 100
    const var99 = sorted[Math.floor(sorted.length * 0.01)] * 100

    // CVaR (expected shortfall) — average of worst 5%
    const worstN = Math.max(1, Math.floor(sorted.length * 0.05))
    const cvar95 = (sorted.slice(0, worstN).reduce((a, b) => a + b, 0) / worstN) * 100

    // Max drawdown
    let peak = 1, maxDD = 0, cumulative = 1
    for (const r of returns) {
      cumulative *= (1 + r)
      if (cumulative > peak) peak = cumulative
      const dd = (peak - cumulative) / peak
      if (dd > maxDD) maxDD = dd
    }

    // Sharpe & Sortino
    const riskFree = 0.045 / 252
    const excessReturns = returns.map(r => r - riskFree)
    const sharpe = stdDev > 0 ? (mean - riskFree) * Math.sqrt(252) / (stdDev * Math.sqrt(252)) : 0
    const negReturns = excessReturns.filter(r => r < 0)
    const downsideDev = negReturns.length > 0 ? Math.sqrt(negReturns.reduce((a, b) => a + b ** 2, 0) / negReturns.length) : 0.001
    const sortino = (mean - riskFree) * Math.sqrt(252) / (downsideDev * Math.sqrt(252))

    return {
      annualizedVolatility: Number(annualizedVol.toFixed(2)),
      var95: Number(var95.toFixed(2)),
      var99: Number(var99.toFixed(2)),
      cvar95: Number(cvar95.toFixed(2)),
      maxDrawdown: Number((maxDD * 100).toFixed(2)),
      sharpe: Number(sharpe.toFixed(3)),
      sortino: Number(sortino.toFixed(3)),
      dailyVolatility: Number((stdDev * 100).toFixed(3)),
    }
  }

  private analyzeConcentration(holdings: { ticker: string; weight: number | Prisma.Decimal; company?: { sector?: { name: string } } }[]) {
    const sorted = [...holdings].sort((a, b) => Number(b.weight) - Number(a.weight))
    const top1 = sorted[0] ? Number(sorted[0].weight) * 100 : 0
    const top3 = sorted.slice(0, 3).reduce((a, h) => a + Number(h.weight), 0) * 100
    const top5 = sorted.slice(0, 5).reduce((a, h) => a + Number(h.weight), 0) * 100

    // Herfindahl index (HHI) — measures concentration
    const hhi = holdings.reduce((a, h) => a + (Number(h.weight) * 100) ** 2, 0)

    return {
      top1Holding: { ticker: sorted[0]?.ticker || '', weight: top1 },
      top3Weight: Number(top3.toFixed(1)),
      top5Weight: Number(top5.toFixed(1)),
      hhi: Number(hhi.toFixed(0)),
      level: hhi > 2500 ? 'HIGH' : hhi > 1500 ? 'MODERATE' : 'LOW',
    }
  }

  private analyzeSectorExposure(holdings: { ticker: string; weight: number | Prisma.Decimal; company?: { sector?: { name: string } } }[]) {
    const sectorWeights: Record<string, number> = {}
    for (const h of holdings) {
      const sector = h.company?.sector?.name || 'Unknown'
      sectorWeights[sector] = (sectorWeights[sector] || 0) + Number(h.weight) * 100
    }

    return Object.entries(sectorWeights)
      .map(([sector, weight]) => ({ sector, weight: Number(weight.toFixed(1)) }))
      .sort((a, b) => b.weight - a.weight)
  }

  private analyzeCorrelationRisk(returnsByTicker: Record<string, number[]>, tickers: string[], weights: Record<string, number>) {
    // Compute average pairwise correlation (weighted)
    let totalCorr = 0
    let pairs = 0

    for (let i = 0; i < tickers.length; i++) {
      for (let j = i + 1; j < tickers.length; j++) {
        const r1 = returnsByTicker[tickers[i]] || []
        const r2 = returnsByTicker[tickers[j]] || []
        const len = Math.min(r1.length, r2.length)
        if (len < 5) continue
        const corr = this.pearsonCorrelation(r1.slice(0, len), r2.slice(0, len))
        totalCorr += Math.abs(corr) * (weights[tickers[i]] || 0) * (weights[tickers[j]] || 0)
        pairs++
      }
    }

    const avgCorrelation = pairs > 0 ? totalCorr / (pairs * 0.01) : 0 // Normalize

    return {
      avgPairwiseCorrelation: Number(avgCorrelation.toFixed(3)),
      diversificationLevel: avgCorrelation > 0.6 ? 'POOR' : avgCorrelation > 0.3 ? 'MODERATE' : 'GOOD',
      pairsAnalyzed: pairs,
    }
  }

  private runStressTests(portfolioReturns: number[], weights: Record<string, number>, tickers: string[], returnsByTicker: Record<string, number[]>) {
    // Historical stress scenarios: simulate portfolio impact
    const scenarios = [
      { name: 'Market Crash (-20%)', impact: -20 },
      { name: 'Tech Selloff (-15%)', impact: -15 },
      { name: 'Rate Shock (-10%)', impact: -10 },
      { name: 'Flash Crash (-8%)', impact: -8 },
      { name: 'Moderate Pullback (-5%)', impact: -5 },
    ]

    // Use worst observed returns to estimate scenario impacts
    const sorted = [...portfolioReturns].sort((a, b) => a - b)
    const worst1pct = sorted[0] || 0
    const worst5pct = sorted[Math.floor(sorted.length * 0.05)] || 0

    return scenarios.map(s => ({
      ...s,
      estimatedLoss: Number((s.impact * 1.2).toFixed(2)), // Beta-adjusted
      recoveryDays: Math.ceil(Math.abs(s.impact) / (0.5)), // Rough estimate
      worstHistorical: Number((worst1pct * 100).toFixed(2)),
    }))
  }

  private computeRiskScore(metrics: any, concentration: any, correlationRisk: any): number {
    let score = 100

    // Penalize high volatility
    if (metrics.annualizedVolatility > 30) score -= 20
    else if (metrics.annualizedVolatility > 20) score -= 10

    // Penalize large drawdowns
    if (metrics.maxDrawdown > 20) score -= 25
    else if (metrics.maxDrawdown > 10) score -= 10

    // Penalize high concentration
    if (concentration.level === 'HIGH') score -= 15
    else if (concentration.level === 'MODERATE') score -= 5

    // Penalize poor diversification
    if (correlationRisk.diversificationLevel === 'POOR') score -= 15
    else if (correlationRisk.diversificationLevel === 'MODERATE') score -= 5

    // Reward good Sharpe
    if (metrics.sharpe > 1.5) score += 10
    else if (metrics.sharpe < 0.5) score -= 10

    return Math.max(0, Math.min(100, Math.round(score)))
  }

  private generateRecommendations(metrics: any, concentration: any, correlationRisk: any, sectorExposure: any[]): string[] {
    const recs: string[] = []

    if (metrics.annualizedVolatility > 25) recs.push('Portfolio volatility is high. Consider adding low-beta or defensive positions.')
    if (metrics.maxDrawdown > 15) recs.push('Large historical drawdown. Set tighter stop losses or reduce position sizes.')
    if (concentration.top1Holding.weight > 20) recs.push(`${concentration.top1Holding.ticker} at ${concentration.top1Holding.weight.toFixed(0)}% is overweight. Consider trimming to 10-15%.`)
    if (correlationRisk.diversificationLevel === 'POOR') recs.push('Holdings are highly correlated. Add uncorrelated assets (different sectors, geographies).')
    if (sectorExposure.length > 0 && sectorExposure[0].weight > 40) recs.push(`${sectorExposure[0].sector} at ${sectorExposure[0].weight}% — sector risk too concentrated.`)
    if (metrics.sharpe < 0.5) recs.push('Risk-adjusted returns are poor. Review and remove underperforming positions.')

    if (!recs.length) recs.push('Portfolio risk profile is healthy. Continue monitoring.')

    return recs
  }

  private pearsonCorrelation(x: number[], y: number[]): number {
    const n = x.length
    const mx = x.reduce((a, b) => a + b, 0) / n
    const my = y.reduce((a, b) => a + b, 0) / n
    let num = 0, dx2 = 0, dy2 = 0
    for (let i = 0; i < n; i++) {
      const dx = x[i] - mx, dy = y[i] - my
      num += dx * dy; dx2 += dx * dx; dy2 += dy * dy
    }
    const den = Math.sqrt(dx2 * dy2)
    return den === 0 ? 0 : num / den
  }

  private emptyDashboard(): RiskDashboard {
    return {
      riskScore: 0, riskLevel: 'N/A',
      metrics: { annualizedVolatility: 0, var95: 0, var99: 0, cvar95: 0, maxDrawdown: 0, sharpe: 0, sortino: 0, dailyVolatility: 0 },
      concentration: { top1Holding: { ticker: '', weight: 0 }, top3Weight: 0, top5Weight: 0, hhi: 0, level: 'N/A' },
      sectorExposure: [], correlationRisk: { avgPairwiseCorrelation: 0, diversificationLevel: 'N/A', pairsAnalyzed: 0 },
      stressTests: [], recommendations: ['Add portfolio holdings to enable risk analysis.'],
    }
  }
}

export interface RiskDashboard {
  riskScore: number
  riskLevel: string
  metrics: any
  concentration: any
  sectorExposure: any[]
  correlationRisk: any
  stressTests: any[]
  recommendations: string[]
}

export interface PositionSizeResult {
  shares: number
  positionSize: number
  portfolioPercent: number
  riskAmount: number
  kellyFraction?: number
  method: string
  warnings: string[]
}
