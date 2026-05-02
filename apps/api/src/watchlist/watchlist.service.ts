import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class WatchlistService {
  constructor(private prisma: PrismaService) {}

  async getThemes(userId: string) {
    const [themes, standaloneCompanies] = await Promise.all([
      this.prisma.userWatchlistTheme.findMany({
        where:   { userId, isActive: true },
        include: {
          companies: {
            where: { isActive: true },
            orderBy: { addedAt: 'desc' },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.userWatchlistCompany.findMany({
        where: { userId, isActive: true, themeId: null },
        orderBy: { addedAt: 'desc' },
      }),
    ])

    if (!standaloneCompanies.length) {
      return themes
    }

    return [
      {
        id: 'ungrouped',
        name: 'Unassigned',
        slug: 'unassigned',
        description: 'Standalone watchlist tickers',
        emoji: '•',
        companies: standaloneCompanies,
        isActive: true,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
      ...themes,
    ]
  }

  async createTheme(userId: string, data: {
    name:         string
    description?: string
    emoji?:       string
  }) {
    const slug = data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')

    return this.prisma.userWatchlistTheme.upsert({
      where: { userId_slug: { userId, slug } },
      create: { userId, ...data, slug },
      update: {
        description: data.description,
        emoji: data.emoji,
        isActive: true,
      },
    })
  }

  async addCompany(userId: string, data: {
    ticker:      string
    name:        string
    themeId?:    string
    thesis?:     string
    targetPrice?:number
    exchange?:   string
    country?:    string
  }) {
    let themeId = data.themeId || null
    if (themeId) {
      const theme = await this.prisma.userWatchlistTheme.findFirst({
        where: { id: themeId, userId, isActive: true },
      })
      if (!theme) {
        themeId = null
      }
    }

    // Check if already in default universe
    const existing = await this.prisma.company.findUnique({
      where: { ticker: data.ticker.toUpperCase() },
    })

    return this.prisma.userWatchlistCompany.upsert({
      where:  { userId_ticker: { userId, ticker: data.ticker.toUpperCase() } },
      create: {
        userId,
        ticker:              data.ticker.toUpperCase(),
        name:                data.name,
        themeId,
        thesis:              data.thesis  || null,
        targetPrice:         data.targetPrice || null,
        exchange:            data.exchange || 'NYSE',
        country:             data.country  || 'US',
        isInDefaultUniverse: !!existing,
      },
      update: {
        name:        data.name,
        themeId,
        thesis:      data.thesis     || null,
        targetPrice: data.targetPrice|| null,
        isActive:    true,
      },
    })
  }

  async removeCompany(userId: string, ticker: string) {
    return this.prisma.userWatchlistCompany.update({
      where: { userId_ticker: { userId, ticker: ticker.toUpperCase() } },
      data:  { isActive: false },
    })
  }

  async getWatchlistSignals(userId: string, limit = 20) {
    const watched = await this.prisma.userWatchlistCompany.findMany({
      where: { userId, isActive: true },
      include: {
        theme: {
          select: { id: true, name: true },
        },
      },
    })

    if (!watched.length) {
      return []
    }

    const byTicker = new Map(watched.map((company) => [company.ticker, company]))
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const signals = await this.prisma.signal.findMany({
      where: {
        ticker: { in: watched.map((company) => company.ticker) },
        generatedAt: { gte: since },
      },
      orderBy: { score: 'desc' },
      take: limit,
    })

    return signals.map((signal) => {
      const company = byTicker.get(signal.ticker)
      return {
        id: signal.id,
        ticker: signal.ticker,
        companyName: company?.name || signal.ticker,
        articleId: signal.articleId,
        score: signal.score,
        label: signal.label,
        confidence: signal.confidence,
        explanation: signal.explanation,
        themeId: company?.themeId || null,
        themeName: company?.theme?.name || null,
        generatedAt: signal.generatedAt,
        expiresAt: signal.expiresAt,
      }
    })
  }

  async deleteTheme(userId: string, id: string) {
    await this.prisma.userWatchlistCompany.updateMany({
      where: { userId, themeId: id },
      data: { themeId: null },
    })

    return this.prisma.userWatchlistTheme.updateMany({
      where: { id, userId },
      data:  { isActive: false },
    })
  }
}