import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class NewsService {
  constructor(private prisma: PrismaService) {}

  async getArticles(options: {
    limit?:          number
    ticker?:         string
    eventType?:      string
    macroOnly?:      boolean
    portfolioTickers?: string[]
  }) {
    const {
      limit    = 30,
      ticker,
      eventType,
      macroOnly = false,
    } = options

    const where: any = {}

    if (ticker) {
      where.companies = {
        some: { ticker },
      }
    }

    if (eventType) where.eventType = eventType

    if (macroOnly) {
      where.eventSeverity = { in: ['medium', 'high', 'critical'] }
    }

    const articles = await this.prisma.article.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      take:    limit,
      include: {
        companies: {
          include: {
            company: {
              select: { ticker: true, name: true },
            },
          },
        },
        signals: {
          orderBy: { score: 'desc' },
          take:    1,
          select:  { score: true, label: true },
        },
      },
    })

    return {
      articles: articles.map(a => ({
        id:            a.id,
        title:         a.title,
        summary:       a.summary,
        url:           a.url,
        sourceName:    a.sourceName,
        publishedAt:   a.publishedAt,
        sentimentLabel:a.sentimentLabel,
        sentimentScore:a.sentimentScore,
        eventType:     a.eventType,
        eventSeverity: a.eventSeverity,
        velocityScore: a.velocityScore,
        tickers: a.companies.map(c => ({
          ticker:        c.ticker,
          name:          c.company.name,
          relevanceScore:c.relevanceScore,
          inTitle:       c.inTitle,
        })),
        topSignal: a.signals[0] || null,
      })),
      total: articles.length,
    }
  }

  async getArticle(id: string) {
    return this.prisma.article.findUnique({
      where: { id },
      include: {
        companies: {
          include: {
            company: {
              select: {
                ticker: true,
                name:   true,
                sector: { select: { name: true } },
              },
            },
          },
        },
        signals: {
          include: {
            company: { select: { ticker: true, name: true } },
          },
        },
      },
    })
  }
}