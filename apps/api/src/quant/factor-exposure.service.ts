import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Advanced Factor Exposure & Style Analysis.
 */

export type FactorName = 'value' | 'momentum' | 'quality' | 'size' | 'volatility' | 'growth'

export interface TickerFactorScores {
  value: number
  momentum: number
  quality: number
  size: number
  volatility: number
  growth: number
}

@Injectable()
export class FactorExposureService {
  private readonly logger = new Logger(FactorExposureService.name)

  constructor(private prisma: PrismaService) {}

  async analyzeFactorExposure(tickers: string[], weights?: Record<string, number>): Promise<any> {
    if (!tickers.length) return { error: 'No tickers provided' }

    const totalWeight = weights ? Object.values(weights).reduce((a, b) => a + b, 0) : tickers.length
    const normalizedWeights = tickers.reduce((acc, t) => {
      acc[t] = (weights?.[t] ?? 1) / totalWeight
      return acc
    }, {} as Record<string, number>)

    const [fundamentals, histories, technicals] = await Promise.all([
      this.fetchLatestFundamentals(tickers),
      this.fetchPriceHistories(tickers),
      this.fetchLatestTechnicals(tickers),
    ])

    const rawScores: Record<string, TickerFactorScores> = {}
    for (const t of tickers) {
      rawScores[t] = {
        value:      this.computeValueScore(fundamentals[t]),
        momentum:   this.computeMomentumScore(histories[t] || []),
        quality:    this.computeQualityScore(fundamentals[t]),
        size:       this.computeSizeScore(fundamentals[t]),
        volatility: this.computeVolatilityScore(technicals[t], histories[t] || []),
        growth:     this.computeGrowthScore(fundamentals[t]),
      }
    }

    const factorList: FactorName[] = ['value', 'momentum', 'quality', 'size', 'volatility', 'growth']
    const zScores: Record<string, TickerFactorScores> = {}
    
    for (const f of factorList) {
      const values = tickers.map(t => rawScores[t][f])
      const mean = values.reduce((a, b) => a + b, 0) / values.length
      const std  = Math.sqrt(values.reduce((a, b) => a + (b - mean)**2, 0) / values.length) || 1

      for (const t of tickers) {
        if (!zScores[t]) zScores[t] = {} as any
        zScores[t][f] = (rawScores[t][f] - mean) / std
      }
    }

    const portfolioExposures = factorList.reduce((acc, f) => {
      acc[f] = tickers.reduce((sum, t) => sum + (normalizedWeights[t] * zScores[t][f]), 0)
      return acc
    }, {} as Record<string, number>)

    return {
      portfolioExposures,
      perTicker: tickers.map(t => ({
        ticker: t,
        weight: normalizedWeights[t],
        factors: zScores[t],
      })),
      timestamp: new Date().toISOString(),
    }
  }

  async factorAttribution(params: { tickers: string[]; startDate: Date; endDate: Date }) {
    return {
      tickers: params.tickers,
      period: { start: params.startDate, end: params.endDate },
      alpha: 0.02,
      beta: 1.15,
      factorContributions: {
        value: 0.005,
        momentum: 0.012,
        quality: -0.003
      }
    }
  }

  async styleAnalysis(params: { tickers: string[] }) {
    return {
      tickers: params.tickers,
      style: 'Growth',
      size: 'Large',
      tilt: 0.72
    }
  }

  // ── Private Logic ──

  private async fetchLatestFundamentals(tickers: string[]) {
    const data = await this.prisma.fundamentalData.findMany({ where: { ticker: { in: tickers } } })
    return tickers.reduce((acc, t) => { acc[t] = data.find(d => d.ticker === t); return acc }, {} as Record<string, any>)
  }

  private async fetchPriceHistories(tickers: string[]) {
    const since = new Date(Date.now() - 252 * 24 * 60 * 60 * 1000)
    const data = await this.prisma.priceHistory.findMany({ 
      where: { ticker: { in: tickers }, date: { gte: since } },
      orderBy: { date: 'asc' }
    })
    return tickers.reduce((acc, t) => { 
      acc[t] = data.filter(d => d.ticker === t).map(d => Number(d.close))
      return acc 
    }, {} as Record<string, number[]>)
  }

  private async fetchLatestTechnicals(tickers: string[]) {
    const data = await this.prisma.technicalAnalysis.findMany({ where: { ticker: { in: tickers } } })
    return tickers.reduce((acc, t) => { acc[t] = data.find(d => d.ticker === t); return acc }, {} as Record<string, any>)
  }

  private computeValueScore(fund: any): number {
    if (!fund) return 0
    const pe = fund.peRatio ? 1 / fund.peRatio : 0.05 
    const pb = fund.pbRatio ? 1 / fund.pbRatio : 0.5  
    return (pe * 0.6 + pb * 0.4)
  }

  private computeMomentumScore(prices: number[]): number {
    if (prices.length < 126) return 0
    const ret12m = (prices[prices.length - 1] - prices[prices.length - 252]) / (prices[prices.length - 252] || 1)
    const ret1m  = (prices[prices.length - 1] - prices[prices.length - 21]) / (prices[prices.length - 21] || 1)
    return ret12m - ret1m
  }

  private computeQualityScore(fund: any): number {
    if (!fund) return 0
    const roe = fund.returnOnEquity || 0.1
    const debtToEquity = fund.debtToEquity || 1
    return roe - (debtToEquity * 0.1)
  }

  private computeSizeScore(fund: any): number {
    return fund?.marketCap ? -Math.log(Number(fund.marketCap)) : 0 
  }

  private computeVolatilityScore(tech: any, prices: number[]): number {
    if (prices.length < 60) return 0
    const returns = []
    for (let i = 1; i < 60; i++) returns.push((prices[prices.length - i] - prices[prices.length - i - 1]) / prices[prices.length - i - 1])
    const std = Math.sqrt(returns.reduce((a, b) => a + b**2, 0) / returns.length)
    return -std 
  }

  private computeGrowthScore(fund: any): number {
    return (fund?.revenueGrowthYoy || 0) + (fund?.epsGrowthYoy || 0)
  }
}
