import { Controller, Get, Param } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { EntryExitService } from '../entryexit/entryexit.service'

@Controller('api/analysis')
export class AnalysisController {
  constructor(
  private prisma:         PrismaService,
  private entryExitService: EntryExitService,
) {}

  // GET /api/analysis/:ticker
  // Returns all analysis layers for one stock
  @Get(':ticker')
  async getAnalysis(@Param('ticker') ticker: string) {
    const t = ticker.toUpperCase()
    const since = new Date(Date.now() - 48 * 60 * 60 * 1000)

    const [quote, technical, fundamental, multiFactorScore, recentSignals, priceHistory, insiderActivity] =
      await Promise.all([
        this.prisma.stockQuote.findFirst({
          where: { ticker: t }, orderBy: { fetchedAt: 'desc' },
        }),
        this.prisma.technicalAnalysis.findFirst({
          where: { ticker: t }, orderBy: { date: 'desc' },
        }),
        this.prisma.fundamentalData.findUnique({ where: { ticker: t } }),
        this.prisma.multiFactorScore.findFirst({
          where: { ticker: t }, orderBy: { computedAt: 'desc' },
        }),
        this.prisma.signal.findMany({
          where: { ticker: t, generatedAt: { gte: since } },
          orderBy: { score: 'desc' },
          take: 5,
          include: { article: { select: { title: true, url: true, sourceName: true } } },
        }),
        this.prisma.priceHistory.findMany({
          where: { ticker: t },
          orderBy: { date: 'desc' },
          take: 30,
        }),
        this.prisma.insiderTransaction.findMany({
            where:   { ticker: t },
            orderBy: { transactionDate: 'desc' },
            take:    10,
    }),
      ])

    const entryExit = await this.entryExitService.calculate(t)

    const company = await this.prisma.company.findUnique({ where: { ticker: t }, select: { name: true } })
    return {
      ticker: t,
      companyName: company?.name ?? '',
      quote,
      technical,
      fundamental,
      multiFactorScore,
      signals: recentSignals,
      priceHistory: priceHistory.reverse(), // chronological order for charts
      insiderActivity,
      entryExit,
    }
  }

  // GET /api/analysis/top/multifactor
  // Returns top 20 stocks by multi-factor score today
  @Get('top/multifactor')
  async getTopMultiFactor() {
    const since = new Date(Date.now() - 48 * 60 * 60 * 1000)
    return this.prisma.multiFactorScore.findMany({
      where:   { computedAt: { gte: since } },
      orderBy: { finalScore: 'desc' },
      take:    20,
    })
  }
}