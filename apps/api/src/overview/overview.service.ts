import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class OverviewService {
  constructor(private prisma: PrismaService) {}

  async getOverview() {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const [signals, alerts, articles, sectors] = await Promise.all([
      this.prisma.signal.findMany({
        where: { generatedAt: { gte: since } },
        orderBy: { generatedAt: 'desc' },
        take: 200,
      }),
      this.prisma.alert.findMany({
        where: { sentAt: { gte: since } },
        orderBy: { sentAt: 'desc' },
        take: 10,
      }),
      this.prisma.article.count({
        where: { fetchedAt: { gte: since } },
      }),
      this.prisma.sector.findMany({
        include: {
          companies: {
            where: { isActive: true },
            select: { ticker: true },
          },
        },
        orderBy: { name: 'asc' },
      }),
    ])

    const globalSentiment =
      signals.length > 0
        ? Math.round(signals.reduce((sum, s) => sum + s.score, 0) / signals.length)
        : 50

    const sectorHeatmap = await Promise.all(sectors.map(async (sector) => {
      const sectorTickers = sector.companies.map((c) => c.ticker)
      const sectorSignals = signals.filter((s) => sectorTickers.includes(s.ticker))

      // Find top recommendation in sector using MultiFactorScore
      const topMF = await this.prisma.multiFactorScore.findFirst({
        where: {
          ticker: { in: sectorTickers },
          computedAt: { gte: since },
        },
        orderBy: { finalScore: 'desc' },
        select: { ticker: true, finalScore: true, finalLabel: true },
      })

      const avgScore =
        sectorSignals.length > 0
          ? Math.round(
              sectorSignals.reduce((sum, s) => sum + s.score, 0) / sectorSignals.length
            )
          : 50

      const direction =
        avgScore >= 60 ? 'bullish' :
        avgScore <= 40 ? 'bearish' :
        'neutral'

      return {
        sectorId: sector.slug,
        sectorName: sector.name,
        slug: sector.slug,
        avgScore,
        score: avgScore,
        direction,
        signalCount: sectorSignals.length,
        companyCount: sector.companies.length,
        topTicker: topMF?.ticker || sectorSignals[0]?.ticker || null,
        topScore: topMF?.finalScore || sectorSignals[0]?.score || null,
      }
    }))

    const macroEventsToday = await this.prisma.article.count({
      where: {
        fetchedAt: { gte: since },
        eventSeverity: { in: ['high', 'critical'] },
      },
    })

    const newSuggestions = alerts.filter((a) =>
      ['STRONG_BUY', 'STRONG_SELL', 'DIVERGENCE'].includes(a.type)
    ).length

    return {
      globalSentimentScore: globalSentiment,
      globalDirection:
        globalSentiment >= 60 ? 'bullish' :
        globalSentiment <= 40 ? 'bearish' :
        'neutral',
      macroEventsToday,
      articlesToday: articles,
      newSuggestions,
      sectorHeatmap,
      recentAlerts: alerts,
      lastUpdated: new Date().toISOString(),
    }
  }

  async getSectorCompanies(slug: string) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const sector = await this.prisma.sector.findUnique({
      where: { slug },
      include: {
        companies: {
          where: { isActive: true },
          include: {
            signals: {
              where: {
                generatedAt: { gte: since },
              },
              orderBy: { generatedAt: 'desc' },
              take: 1,
            },
            quotes: {
              orderBy: { fetchedAt: 'desc' },
              take: 1,
            },
            multiFactorScores: {
              orderBy: { computedAt: 'desc' },
              take: 1,
            },
          },
          orderBy: { ticker: 'asc' },
        },
      },
    })

    if (!sector) return null

    const companies = sector.companies.map((company) => ({
      ticker: company.ticker,
      name: company.name,
      score: company.signals[0]?.score ?? 50,
      label: company.signals[0]?.label ?? 'WATCH',
      signalSummary:
        company.signals[0]?.explanation ||
        'No recent signals',
      price: company.quotes[0]?.price ?? null,
      changePct: company.quotes[0]?.changePct ?? null,
      finalScore: company.multiFactorScores[0]?.finalScore ?? 50,
      finalLabel: company.multiFactorScores[0]?.finalLabel ?? 'WATCH',
    }))

    return {
      sector: {
        id: sector.id,
        name: sector.name,
        slug: sector.slug,
        description: sector.description,
      },
      companies,
    }
  }
}