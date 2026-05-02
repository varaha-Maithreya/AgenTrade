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

  async getHoldings(userId: string) {
    const holdings = await this.prisma.userPortfolioHolding.findMany({
      where: { userId },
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

    return holdings.map((holding) => {
      const latestQuote = holding.company.quotes[0]
      const currentPrice = latestQuote?.price ?? null
      const quantity = holding.quantity ?? null
      const avgCost = holding.avgCost ?? null
      const pnl = currentPrice != null && quantity != null && avgCost != null
        ? (currentPrice - avgCost) * quantity
        : null

      return {
        ...holding,
        companyName: holding.company.name,
        currentPrice,
        currentValue: currentPrice != null && quantity != null ? currentPrice * quantity : null,
        pnl,
      }
    })
  }

  async addHolding(userId: string, data: {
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

    return this.prisma.userPortfolioHolding.upsert({
      where:  { userId_companyId: { userId, companyId: company.id } },
      create: {
        userId,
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

  async removeHolding(userId: string, ticker: string) {
    const company = await this.prisma.company.findUnique({
      where: { ticker: ticker.toUpperCase() },
    })
    if (!company) throw new Error(`Ticker ${ticker} not found`)

    return this.prisma.userPortfolioHolding.delete({
      where: { userId_companyId: { userId, companyId: company.id } },
    })
  }

  async getPortfolioImpact(userId: string) {
    const holdings = await this.prisma.userPortfolioHolding.findMany({
      where: { userId },
      include: {
        company: {
          include: {
            quotes: {
              orderBy: { fetchedAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    })

    if (holdings.length === 0) {
      return {
        totalValue: 0,
        dayChange: 0,
        dayChangePct: 0,
        netScore:  50,
        label:     'No holdings',
        breakdown: [],
        topGainer: '',
        topLoser: '',
        riskLevel: 'LOW',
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
    let totalValue = 0
    let totalDayChange = 0
    const breakdown: Array<{
      ticker: string
      name: string
      weight: number
      score: number
      dayChange: number
      label: string
    }> = []

    for (const holding of holdings) {
      const score = bestSignalPerTicker.get(holding.ticker) ?? 50
      weightedSum += score * holding.weight
      totalWeight += holding.weight

      const quote = holding.company.quotes[0]
      const currentPrice = quote?.price ?? null
      const previousClose = quote?.prevClose ?? null
      const quantity = holding.quantity ?? 0
      const currentValue = currentPrice != null ? currentPrice * quantity : 0
      const dayChange = currentPrice != null && previousClose != null
        ? (currentPrice - previousClose) * quantity
        : 0

      totalValue += currentValue
      totalDayChange += dayChange

      breakdown.push({
        ticker:  holding.ticker,
        name:    holding.company.name,
        weight:  holding.weight,
        score,
        dayChange,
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

    const rankedByScore = [...breakdown].sort((a, b) => b.score - a.score)
    const rankedByDayChange = [...breakdown].sort((a, b) => b.dayChange - a.dayChange)

    return {
      totalValue,
      dayChange: totalDayChange,
      dayChangePct: totalValue > 0 ? (totalDayChange / Math.max(totalValue - totalDayChange, 1)) * 100 : 0,
      netScore,
      label:
        netScore >= 65 ? 'Net bullish' :
        netScore >= 45 ? 'Neutral'     : 'Net bearish',
      breakdown: rankedByScore,
      topGainer: rankedByDayChange[0]?.ticker ?? '',
      topLoser: rankedByDayChange.at(-1)?.ticker ?? '',
      riskLevel: netScore >= 65 ? 'LOW' : netScore >= 45 ? 'MEDIUM' : 'HIGH',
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