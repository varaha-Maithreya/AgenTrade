import { Controller, Post } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { PrismaService } from '../prisma/prisma.service'
import { PriceService } from '../prices/price.service'
import { TechnicalService } from '../technical/technical.service'
import { FundamentalService } from '../fundamentals/fundamental.service'
import { MultiFactorService } from '../multifactor/multifactor.service'

@Controller('api/trigger')
export class AnalysisTriggerController {
  constructor(
    private prisma: PrismaService,
    @InjectQueue('analysis') private analysisQueue: Queue,
    private priceService: PriceService,
    private technicalService: TechnicalService,
    private fundamentalService: FundamentalService,
    private multiFactorService: MultiFactorService,
  ) {}

  // Manually trigger a full price + analysis run
  // POST http://localhost:3001/api/trigger/full-analysis
  @Post('full-analysis')
  async triggerFullAnalysis() {
    console.log('Manual trigger: starting full analysis pipeline...')

    // Step 1: Fetch live quotes for all companies
    await this.priceService.refreshLiveQuotes()

    // Step 2: Fetch 30-day price history (first 24 companies)
    await this.priceService.refreshPriceHistory()

    // Step 3: Run technical analysis
    await this.technicalService.runDailyAnalysis()

    // Step 4: Fetch fundamentals
    await this.fundamentalService.refreshFundamentals()

    // Step 5: Compute multi-factor scores
    await this.multiFactorService.computeAllScores()

    return {
      success: true,
      message: 'Full analysis pipeline completed',
      timestamp: new Date().toISOString(),
    }
  }

  // Trigger just quotes (fast — 30 seconds)
  @Post('quotes')
  async triggerQuotes() {
    await this.priceService.refreshLiveQuotes()
    return { success: true, message: 'Live quotes refreshed' }
  }

  // Trigger just history + technical (takes 2-3 minutes)
  @Post('technical')
  async triggerTechnical() {
    await this.priceService.refreshPriceHistory()
    await this.technicalService.runDailyAnalysis()
    return { success: true, message: 'Price history and technical analysis complete' }
  }

  // Requeue all unprocessed articles for NLP analysis
  // POST http://localhost:3001/api/trigger/requeue-nlp
  @Post('requeue-nlp')
  async requeueUnprocessed() {
    const articles = await this.prisma.article.findMany({
      where: { isProcessed: false },
      select: { id: true, title: true, summary: true },
      take: 2000,
    })

    for (const article of articles) {
      await this.analysisQueue.add('analyze-article', {
        articleId: article.id,
        title: article.title,
        summary: article.summary ?? '',
      }, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      })
    }

    return { queued: articles.length, message: `Queued ${articles.length} unprocessed articles for NLP analysis` }
  }
}