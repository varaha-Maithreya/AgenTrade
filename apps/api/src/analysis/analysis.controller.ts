import { Controller, Get, Param, Logger, Query } from '@nestjs/common'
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
  async getAnalysis(
    @Param('ticker') ticker: string, 
    @Query('days') days?: string,
    @Query('start') start?: string,
    @Query('end') end?: string
  ) {
    const t = ticker.toUpperCase()
    const parsedDays = Number.parseInt(days ?? '365', 10)
    const historyDays = Number.isFinite(parsedDays) ? Math.min(Math.max(parsedDays, 30), 2000) : 365
    
    // Date range filtering
    const dateFilter: any = { ticker: t }
    if (start || end) {
      dateFilter.date = {}
      if (start) dateFilter.date.gte = new Date(start)
      if (end) dateFilter.date.lte = new Date(end)
    }

    const startTime = Date.now()
    this.logger.log(`[ANALYSIS] Starting deep scan for ${t}`)
    
    // JIT Ingestion: Ensure ticker exists and has data
    try {
      // Price history must be fetched FIRST because Technicals and MultiFactor depend on it
      await this.priceService.ensurePriceData(t).catch(err => 
        this.logger.error(`[ANALYSIS] Price data failed for ${t}: ${err.message}`)
      )
      
      await Promise.all([
        this.fundamentalService.ensureFundamentalsData(t).catch(err =>
          this.logger.error(`[ANALYSIS] Fundamentals failed for ${t}: ${err.message}`)
        ),
        this.technicalService.ensureTechnicalAnalysis(t).catch(err =>
          this.logger.error(`[ANALYSIS] Technical failed for ${t}: ${err.message}`)
        )
      ])
      
      // MultiFactor depends on both Technical and Fundamentals
      await this.multiFactorService.ensureMultiFactorScore(t).catch(err =>
        this.logger.error(`[ANALYSIS] MultiFactor failed for ${t}: ${err.message}`)
      )
    } catch (err) {
      this.logger.warn(`[ANALYSIS] JIT Ingestion phase completed with warnings for ${t}`)
    }

    const since = new Date(Date.now() - 48 * 60 * 60 * 1000)

    try {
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
            take: 10,
            include: { article: { select: { title: true, url: true, sourceName: true } } },
          }),
          this.prisma.priceHistory.findMany({
            where: dateFilter,
            orderBy: { date: 'desc' },
            take: (start || end) ? undefined : historyDays,
          }),
          this.insiderService.getInsiderActivity(t).catch(err => {
            this.logger.warn(`[ANALYSIS] Insider fetch failed for ${t}: ${err.message}`)
            return null
          }),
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

      // Entry/Exit levels
      const entryExit = await this.entryExitService.calculate(t).catch(err => {
        this.logger.warn(`[ANALYSIS] EntryExit failed for ${t}: ${err.message}`)
        return null
      })

      const company = await this.prisma.company.findUnique({ where: { ticker: t }, select: { name: true } })
      
      this.logger.log(`[ANALYSIS] Completed scan for ${t} in ${Date.now() - startTime}ms`)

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
    } catch (err) {
      this.logger.error(`[ANALYSIS] CRITICAL FAILURE for ${t}: ${err.message}`, err.stack)
      throw err
    }
  }

  // GET /api/analysis/top/multifactor
  // Returns top 20 stocks by multi-factor score
  @Get('top/multifactor')
  async getTopMultiFactor() {
    // Look back 7 days instead of 48h to be more robust for weekends/holidays
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    return this.prisma.multiFactorScore.findMany({
      where:   { computedAt: { gte: since } },
      orderBy: { finalScore: 'desc' },
      take:    20,
    })
  }
}