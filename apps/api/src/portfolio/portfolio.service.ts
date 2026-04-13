import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaService } from '../prisma/prisma.service'
import axios from 'axios'

@Injectable()
export class PortfolioService {
  private readonly logger = new Logger(PortfolioService.name)

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  async getHoldings() {
    return this.prisma.portfolioHolding.findMany({
      include: {
        company: {
          include: {
            sector: { select: { name: true, slug: true } },
            quotes: {
              orderBy: { fetchedAt: 'desc' },
              take: 1,
            },
          },
        },
      },
      orderBy: { weight: 'desc' },
    })
  }

  async addHolding(data: {
    ticker: string
    name?: string
    weight: number
    quantity?: number
    avgCost?: number
    notes?: string
  }) {
    const upperTicker = data.ticker.toUpperCase()

    // Find or auto-create the company via yfinance
    let company = await this.prisma.company.findFirst({
      where: { ticker: upperTicker },
    })

    if (!company) {
      this.logger.log(`Company ${upperTicker} not found — fetching from yfinance to auto-create`)
      company = await this.autoCreateCompany(upperTicker, data.name)
    }

    return this.prisma.portfolioHolding.upsert({
      where:  { companyId: company.id },
      create: {
        companyId: company.id,
        ticker:    company.ticker,
        weight:    data.weight,
        quantity:  data.quantity,
        avgCost:   data.avgCost,
        notes:     data.notes,
      },
      update: {
        weight:   data.weight,
        quantity: data.quantity ?? undefined,
        avgCost:  data.avgCost ?? undefined,
        notes:    data.notes ?? undefined,
      },
    })
  }

  async removeHolding(ticker: string) {
    const company = await this.prisma.company.findUnique({
      where: { ticker: ticker.toUpperCase() },
    })
    if (!company) throw new Error(`Ticker ${ticker} not found`)

    return this.prisma.portfolioHolding.delete({
      where: { companyId: company.id },
    })
  }

  async getPortfolioImpact() {
    const holdings = await this.prisma.portfolioHolding.findMany({
      include: { company: true },
    })

    if (holdings.length === 0) {
      return {
        netScore:  50,
        label:     'No holdings',
        breakdown: [],
      }
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const tickers = holdings.map(h => h.ticker)

    const signals = await this.prisma.signal.findMany({
      where: {
        ticker:      { in: tickers },
        generatedAt: { gte: since },
      },
      orderBy: { score: 'desc' },
    })

    // Get best signal per ticker
    const bestSignalPerTicker = new Map<string, number>()
    for (const signal of signals) {
      if (!bestSignalPerTicker.has(signal.ticker)) {
        bestSignalPerTicker.set(signal.ticker, signal.score)
      }
    }

    // Calculate weighted portfolio score
    let weightedSum  = 0
    let totalWeight  = 0
    const breakdown  = []

    for (const holding of holdings) {
      const score = bestSignalPerTicker.get(holding.ticker) ?? 50
      weightedSum += score * holding.weight
      totalWeight += holding.weight

      breakdown.push({
        ticker:  holding.ticker,
        name:    holding.company.name,
        weight:  holding.weight,
        score,
        label:
          score >= 80 ? 'STRONG_BUY' :
          score >= 65 ? 'BUY'        :
          score >= 45 ? 'WATCH'      :
          score >= 35 ? 'SELL'       : 'STRONG_SELL',
      })
    }

    const netScore = totalWeight > 0
      ? Math.round(weightedSum / totalWeight)
      : 50

    return {
      netScore,
      label:
        netScore >= 65 ? 'Net bullish' :
        netScore >= 45 ? 'Neutral'     : 'Net bearish',
      breakdown: breakdown.sort((a, b) => b.score - a.score),
    }
  }

  /**
   * Auto-create a Company record by fetching basic info from yfinance via the NLP service.
   * Falls back to a minimal placeholder if the NLP service is unavailable.
   */
  private async autoCreateCompany(ticker: string, friendlyName?: string) {
    const nlpUrl = this.config.get<string>('NLP_SERVICE_URL') || 'http://localhost:8000'
    const name = friendlyName || ticker

    try {
      await axios.get(`${nlpUrl}/history/${ticker}`, { params: { days: 2 }, timeout: 8000 })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      this.logger.error(
        `NLP service unavailable for ${ticker} — falling back to placeholder (name: ${name})`,
        message,
      )
    }

    // Use first available sector as fallback
    const sector = await this.prisma.sector.findFirst({
      where:  { slug: { in: ['technology', 'finance', 'consumer', 'energy'] } },
      select: { id: true },
    }) ?? await this.prisma.sector.findFirst({ select: { id: true } })

    if (!sector) throw new Error('No sectors seeded. Run initial setup.')

    return this.prisma.company.create({
      data: { ticker, name, sectorId: sector.id, isActive: true },
    })
  }
}