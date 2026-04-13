import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class SignalsService {
  private readonly logger = new Logger(SignalsService.name)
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

    // Deduplicate: keep only the highest-scored signal per (ticker, unique article)
    const seen = new Set<string>()
    const signals = raw.filter(s => {
      const article = (s as any).article
      const url = article?.url ? article.url.split('?')[0].split('#')[0].replace(/\/$/, '') : null
      const title = article?.title ? article.title.toLowerCase().trim().replace(/[^\w\s]/g, '') : null
      
      // Use URL as primary key, fallback to title if URL is missing
      const articleKey = url || title || s.articleId || s.id
      const key = `${s.ticker}:${articleKey}`
      
      if (seen.has(key)) return false
      seen.add(key)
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

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async cleanupOldSignals(): Promise<void> {
    this.logger.log('Starting daily signal cleanup...')
    
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // 7 days
    
    try {
      const [signalsResult, watchlistSignalsResult, alertsResult] = await Promise.all([
        this.prisma.signal.deleteMany({ where: { generatedAt: { lt: cutoff } } }),
        this.prisma.watchlistSignal.deleteMany({ where: { generatedAt: { lt: cutoff } } }),
        this.prisma.alert.deleteMany({ where: { sentAt: { lt: cutoff }, isRead: true } }),
      ])
      
      this.logger.log(`Cleanup complete: removed ${signalsResult.count} signals, ${watchlistSignalsResult.count} watchlist signals, ${alertsResult.count} read alerts`)
    } catch (err) {
      this.logger.error(`Signal cleanup failed: ${err.message}`)
    }
  }
}