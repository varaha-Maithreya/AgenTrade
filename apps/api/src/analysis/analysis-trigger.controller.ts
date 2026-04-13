import { Controller, Post, Logger } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { PrismaService } from '../prisma/prisma.service'
import { PriceService } from '../prices/price.service'
import { TechnicalService } from '../technical/technical.service'
import { FundamentalService } from '../fundamentals/fundamental.service'
import { MultiFactorService } from '../multifactor/multifactor.service'

@Controller('api/trigger')
export class AnalysisTriggerController {
  private readonly logger = new Logger(AnalysisTriggerController.name)

  constructor(
    private prisma: PrismaService,
    @InjectQueue('analysis') private analysisQueue: Queue,
    private priceService: PriceService,
    private technicalService: TechnicalService,
    private fundamentalService: FundamentalService,
    private multiFactorService: MultiFactorService,
  ) {}

  @Post('full-analysis')
  async triggerFullAnalysis() {
    this.logger.log('Manual trigger: starting full analysis pipeline...')
    
    await this.priceService.refreshLiveQuotes()
    await this.priceService.refreshPriceHistory()
    await this.technicalService.runDailyAnalysis()
    await this.fundamentalService.refreshFundamentals()
    await this.multiFactorService.computeAllScores()

    return {
      success: true,
      message: 'Full analysis pipeline completed',
      timestamp: new Date().toISOString(),
    }
  }

  @Post('quotes')
  async triggerQuotes() {
    await this.priceService.refreshLiveQuotes()
    return { success: true, message: 'Live quotes refreshed' }
  }

  @Post('technical')
  async triggerTechnical() {
    await this.priceService.refreshPriceHistory()
    await this.technicalService.runDailyAnalysis()
    return { success: true, message: 'Price history and technical analysis complete' }
  }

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
