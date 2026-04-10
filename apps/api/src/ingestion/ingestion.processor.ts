import { Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { Job } from 'bullmq'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'
import { computeSignalScore, getSourceTrust } from '../signals/scoring/formula'
import { EmbeddingService } from '../search/embedding.service'

interface AnalyzeJob {
  articleId: string
  title: string
  summary: string
}

@Processor('analysis')
export class IngestionProcessor extends WorkerHost {
  private readonly logger = new Logger(IngestionProcessor.name)

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private embeddingService: EmbeddingService,
  ) {
    super()
  }

  async process(job: Job<AnalyzeJob>): Promise<void> {
    const { articleId, title, summary } = job.data

    try {
      // Step 1: Call Python NLP service
      const nlpUrl = this.config.get('NLP_SERVICE_URL') || 'http://localhost:8000'
      let nlp: any
      try {
        const nlpResponse = await axios.post(
          `${nlpUrl}/analyze`,
          { article_id: articleId, title, summary },
          { timeout: 30000 },
        )
        nlp = nlpResponse.data
      } catch (err: any) {
        this.logger.warn(`NLP service unavailable for article ${articleId}: ${err.message}. Using neutral fallback.`)
        nlp = {
          success: true,
          sentiment_score: 0.0,
          sentiment_label: 'neutral',
          sentiment_confidence: 0.5,
          entities: [],
          event_type: 'unknown',
          event_confidence: 0.0,
          matched_keywords: [],
        }
      }

      if (!nlp.success) {
        this.logger.warn(`NLP failed for article ${articleId}: ${nlp.error}`)
        return
      }

      // Step 2: Update article with NLP results
      const article = await this.prisma.article.update({
        where: { id: articleId },
        data: {
          sentimentScore: nlp.sentiment_score,
          sentimentLabel: nlp.sentiment_label,
          sentimentConf:  nlp.sentiment_confidence,
          eventType:      nlp.event_type,
          noveltyScore:   0.8,
          isProcessed:    true,
        },
      })

      // Step 2.5: Generate and store embedding for semantic search
      try {
        const textToEmbed = `${title}. ${summary}`.slice(0, 5000)
        const embedding = await this.embeddingService.generateEmbedding(textToEmbed)
        if (embedding.length > 0) {
          await this.prisma.articleEmbedding.upsert({
            where: { articleId },
            create: {
              articleId,
              embedding: JSON.stringify(embedding),
              model:     'text-embedding-004',
            },
            update: {
              embedding: JSON.stringify(embedding),
              model:     'text-embedding-004',
              indexedAt: new Date(),
            },
          })
        }
      } catch (embErr) {
        this.logger.error(`Failed to generate embedding for ${articleId}: ${embErr instanceof Error ? embErr.message : String(embErr)}`)
      }

      // Step 3: Process each entity found in the article
      for (const entity of nlp.entities || []) {
        // Look up in default company universe first
        const company = await this.prisma.company.findUnique({
          where: { ticker: entity.ticker },
        })

        // If not in default universe, check watchlist
        if (!company) {
          const watchlistCompany = await this.prisma.watchlistCompany.findUnique({
            where: { ticker: entity.ticker },
          })
          if (!watchlistCompany) continue

          // Generate signal for watchlist company
          await this.generateWatchlistSignal(entity, nlp, article, watchlistCompany)
          continue
        }

        // Generate signal for default universe company
        await this.generateSignal(entity, nlp, article, company)
      }

      this.logger.log(
        `Processed: ${articleId} — ${nlp.entities?.length || 0} entities, event: ${nlp.event_type}`,
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.logger.error(`Failed to process article ${articleId}: ${message}`)

      await this.prisma.article.update({
        where: { id: articleId },
        data: { isProcessed: true, processingError: message },
      }).catch(() => {})
    }
  }

  private async generateSignal(
    entity: any,
    nlp: any,
    article: any,
    company: any,
  ): Promise<void> {
    // Save article-company relationship
    await this.prisma.articleCompany.upsert({
      where: {
        articleId_companyId: {
          articleId: article.id,
          companyId: company.id,
        },
      },
      create: {
        articleId:      article.id,
        companyId:      company.id,
        ticker:         entity.ticker,
        relevanceScore: entity.relevance_score,
        mentionCount:   entity.mention_count,
        inTitle:        entity.in_title,
      },
      update: {
        relevanceScore: entity.relevance_score,
      },
    })

    // Compute the signal score using our deterministic formula
    const scoreResult = computeSignalScore({
      sentimentScore: nlp.sentiment_score,
      relevance:      entity.relevance_score,
      sourceTrust:    getSourceTrust(article.sourceName),
      novelty:        article.noveltyScore || 0.8,
      velocity:       article.velocityScore || 0.5,
    })

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

    // Save signal to database
    const signal = await this.prisma.signal.create({
      data: {
        companyId:            company.id,
        ticker:               entity.ticker,
        articleId:            article.id,
        score:                scoreResult.score,
        label:                scoreResult.label,
        sentimentComponent:   scoreResult.components.sentiment,
        relevanceComponent:   scoreResult.components.relevance,
        sourceTrustComponent: scoreResult.components.sourceTrust,
        noveltyComponent:     scoreResult.components.novelty,
        velocityComponent:    scoreResult.components.velocity,
        confidence:           scoreResult.confidence,
        explanation:          scoreResult.explanation,
        expiresAt,
      },
    })

    // Fire alert if signal is strong
    if (
      scoreResult.score >= 75 ||
      scoreResult.label === 'STRONG_BUY' ||
      scoreResult.label === 'STRONG_SELL'
    ) {
      await this.prisma.alert.create({
        data: {
          signalId: signal.id,
          ticker:   entity.ticker,
          type:     scoreResult.label,
          title:    `${scoreResult.label}: ${entity.ticker}`,
          message:  scoreResult.explanation,
          priority: scoreResult.score >= 80 ? 'high' : 'medium',
        },
      })
      this.logger.log(
        `Alert: ${scoreResult.label} for ${entity.ticker} (score: ${scoreResult.score})`,
      )
    }
  }

  private async generateWatchlistSignal(
    entity: any,
    nlp: any,
    article: any,
    watchlistCompany: any,
  ): Promise<void> {
    const scoreResult = computeSignalScore({
      sentimentScore: nlp.sentiment_score,
      relevance:      entity.relevance_score,
      sourceTrust:    getSourceTrust(article.sourceName),
      novelty:        article.noveltyScore || 0.8,
      velocity:       article.velocityScore || 0.5,
    })

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

    await this.prisma.watchlistSignal.create({
      data: {
        ticker:      entity.ticker,
        companyName: watchlistCompany.name,
        articleId:   article.id,
        score:       scoreResult.score,
        label:       scoreResult.label,
        confidence:  scoreResult.confidence,
        explanation: scoreResult.explanation,
        themeId:     watchlistCompany.themeId || null,
        themeName:   null,
        expiresAt,
      },
    })

    this.logger.log(
      `Watchlist signal: ${scoreResult.label} for ${entity.ticker} (score: ${scoreResult.score})`,
    )
  }
}