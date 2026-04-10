import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class SignalsService {
  constructor(private prisma: PrismaService) {}

  async getSignals(options: {
    limit?: number
    label?: string
    ticker?: string
    portfolioOnly?: boolean
    portfolioTickers?: string[]
  }) {
    const {
      limit = 50,
      label,
      ticker,
      portfolioOnly = false,
      portfolioTickers = [],
    } = options

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const where: any = {
      generatedAt: { gte: since },
    }

    if (label) where.label = label
    if (ticker) where.ticker = ticker
    if (portfolioOnly && portfolioTickers.length > 0) {
      where.ticker = { in: portfolioTickers }
    }

    const raw = await this.prisma.signal.findMany({
      where,
      orderBy: { score: 'desc' },
      take: limit * 6, // fetch extra to account for deduplication
      include: {
        article: {
          select: {
            title:     true,
            sourceName:true,
            url:       true,
            publishedAt:true,
            eventType: true,
          },
        },
        company: {
          select: {
            name:   true,
            ticker: true,
            sector: { select: { name: true, slug: true } },
          },
        },
      },
    })

    // Deduplicate: keep only the highest-scored signal per (ticker, article URL)
    const seen = new Map<string, boolean>()
    const signals = raw.filter(s => {
      const key = `${s.ticker}:${(s as any).article?.url ?? s.articleId}`
      if (seen.has(key)) return false
      seen.set(key, true)
      return true
    }).slice(0, limit)

    return {
      signals,
      total: signals.length,
      generatedAt: new Date().toISOString(),
    }
  }

  async getAlerts(options: { unreadOnly?: boolean; limit?: number }) {
    const { unreadOnly = false, limit = 50 } = options

    const where: any = {}
    if (unreadOnly) where.isRead = false

    const alerts = await this.prisma.alert.findMany({
      where,
      orderBy: { sentAt: 'desc' },
      take: limit,
      include: {
        signal: {
          include: {
            article: {
              select: {
                title:     true,
                sourceName:true,
                url:       true,
              },
            },
          },
        },
      },
    })

    return { alerts, total: alerts.length }
  }

  async markAlertRead(alertId: string) {
    return this.prisma.alert.update({
      where: { id: alertId },
      data:  { isRead: true },
    })
  }

  async markAllAlertsRead() {
    return this.prisma.alert.updateMany({
      where: { isRead: false },
      data:  { isRead: true },
    })
  }
}