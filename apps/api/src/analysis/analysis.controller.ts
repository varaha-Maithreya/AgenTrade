import { Controller, Get, Param, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { EntryExitService } from '../entryexit/entryexit.service'
import { PriceService } from '../prices/price.service'
import { TechnicalService } from '../technical/technical.service'
import { FundamentalService } from '../fundamentals/fundamental.service'
import { MultiFactorService } from '../multifactor/multifactor.service'
import { InsiderService } from '../insider/insider.service'

@Controller('api/analysis')
export class AnalysisController {
  private readonly logger = new Logger(AnalysisController.name)

  constructor(
    private prisma: PrismaService,
    private entryExitService: EntryExitService,
    private priceService: PriceService,
    private technicalService: TechnicalService,
    private fundamentalService: FundamentalService,
    private multiFactorService: MultiFactorService,
    private insiderService: InsiderService,
  ) {}

  // GET /api/analysis/:ticker
  // Returns all analysis layers for one stock
  @Get(':ticker')
  async getAnalysis(@Param('ticker') ticker: string) {
    const t = ticker.toUpperCase()
    
    // JIT Ingestion: Ensure ticker exists and has data
    // Don't fail the whole request if data fetching fails - just return what's available
    try {
      this.logger.log(`JIT Ingestion triggered for ${t}`)
      await this.priceService.ensurePriceData(t).catch(err => 
        this.logger.warn(`Price data failed for ${t}: ${err.message}`)
      )
    } catch (err) {
      this.logger.warn(`JIT Ingestion partial failure for ${t}: ${err.message}`)
    }

    try {
      await this.fundamentalService.ensureFundamentalsData(t).catch(err =>
        this.logger.warn(`Fundamentals failed for ${t}: ${err.message}`)
      )
    } catch (err) {
      this.logger.warn(`Fundamentals failed for ${t}: ${err.message}`)
    }

    try {
      await this.technicalService.ensureTechnicalAnalysis(t)
    } catch (err) {
      this.logger.warn(`Technical failed for ${t}: ${err.message}`)
    }

    try {
      await this.multiFactorService.ensureMultiFactorScore(t)
    } catch (err) {
      this.logger.warn(`MultiFactor failed for ${t}: ${err.message}`)
    }

    const since = new Date(Date.now() - 48 * 60 * 60 * 1000)

    const [quote, technical, fundamental, multiFactorScore, recentSignals, priceHistory, insiderRaw] =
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
        this.insiderService.getInsiderActivity(t).catch(() => null),
      ])

    // Format insider activity for frontend
    let insiderActivity = null
    if (insiderRaw) {
      insiderActivity = {
        ticker: t,
        totalBought: insiderRaw.summary.totalBuyValue,
        totalBuys: insiderRaw.summary.buyCount,
        totalSold: insiderRaw.summary.totalSellValue,
        totalSells: insiderRaw.summary.sellCount,
        netPosition: insiderRaw.summary.totalBuyValue - insiderRaw.summary.totalSellValue,
        transactionCount: insiderRaw.transactions.length,
        sentiment: insiderRaw.summary.sentiment,
        netSentiment: insiderRaw.summary.sentiment,
        biggestBuy: insiderRaw.summary.biggestBuy,
        transactions: insiderRaw.transactions.map(tx => ({
          ...tx,
          price: tx.pricePerShare
        }))
      }
    }

    // Always return something - even if no data
    const entryExit = await this.entryExitService.calculate(t).catch(() => null)

    const company = await this.prisma.company.findUnique({ where: { ticker: t }, select: { name: true } })
    
    return {
      ticker: t,
      companyName: company?.name ?? t,
      quote: quote || null,
      technical: technical || null,
      fundamental: fundamental || null,
      multiFactorScore: multiFactorScore || null,
      signals: recentSignals || [],
      priceHistory: priceHistory ? priceHistory.reverse() : [],
      insiderActivity: insiderActivity,
      entryExit: entryExit || null,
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