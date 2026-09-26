import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { Job } from 'bullmq'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'
import { computeSignalScore, getSourceTrust } from '../signals/scoring/formula'
import { EmbeddingService } from '../search/embedding.service'
import { Neo4jService } from '../neo4j/neo4j.service'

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
    private neo4jService: Neo4jService,
  ) {
    super()
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error) {
    this.logger.error(`Job ${job.id} failed: ${error.message}`, error.stack)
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
        this.logger.warn(`NLP service unavailable for article ${articleId}: ${err.message}. Using basic fallback.`)
        
        // Basic ticker detection fallback
        const companies = await this.prisma.company.findMany({ select: { ticker: true, name: true } })
        const detectedEntities = []
        const fullText = `${title} ${summary}`.toUpperCase()
        
        for (const company of companies) {
          if (fullText.includes(company.ticker) || fullText.includes(company.name.toUpperCase())) {
            detectedEntities.push({
              ticker: company.ticker,
              name: company.name,
              relevance_score: fullText.includes(company.ticker) ? 0.9 : 0.7,
              sentiment_score: 0.0, // Neutral
              in_title: title.toUpperCase().includes(company.ticker)
            })
          }
        }

        nlp = {
          success: true,
          is_basic_mode: true,
          sentiment_score: 0.0,
          sentiment_label: 'neutral',
          sentiment_confidence: 0.5,
          entities: detectedEntities,
          locations: [],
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
      // Derive eventSeverity from event_type and sentiment so the weighted
      // global sentiment formula in overview.service.ts can work correctly.
      const derivedSeverity = this.deriveEventSeverity(
        nlp.event_type,
        nlp.sentiment_score,
        nlp.sentiment_confidence,
      )

      const article = await this.prisma.article.update({
        where: { id: articleId },
        data: {
          sentimentScore: nlp.sentiment_score,
          sentimentLabel: nlp.sentiment_label,
          sentimentConf:  nlp.sentiment_confidence,
          eventType:      nlp.event_type,
          eventSeverity:  derivedSeverity,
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

      // Step 2.8: Sync to Neo4j Graph Database for Causal Analysis
      if (this.neo4jService.isConfigured) {
        try {
          const publishedIso = article.publishedAt.toISOString()
          // 1. Create/Update Article Node
          await this.neo4jService.write(
            `MERGE (a:Article {id: $id}) 
             SET a.title = $title, a.sentiment = $sentiment, a.eventType = $eventType, a.severity = $severity, a.publishedAt = datetime($publishedAt)`,
            {
              id: articleId,
              title: article.title,
              sentiment: nlp.sentiment_score,
              eventType: nlp.event_type,
              severity: derivedSeverity,
              publishedAt: publishedIso
            }
          )

          // 2. Create/Update Location Nodes if available
          const locations = nlp.locations || (nlp.location ? [nlp.location] : [])
          for (const loc of locations) {
            if (loc && loc.city) {
              await this.neo4jService.write(
                `MERGE (l:Location {name: $name})
                 SET l.country = $country, l.lat = $lat, l.lon = $lon
                 WITH l
                 MATCH (a:Article {id: $articleId})
                 MERGE (a)-[:LOCATED_IN]->(l)`,
                {
                  name: loc.city,
                  country: loc.country || '',
                  lat: loc.lat || null,
                  lon: loc.lon || null,
                  articleId: articleId
                }
              )
            }
          }

          // 3. Process Entities for Graph
          for (const entity of nlp.entities || []) {
            // Find company and sector in PG
            const comp = await this.prisma.company.findUnique({
              where: { ticker: entity.ticker },
              include: { sector: true }
            })
            if (comp) {
              await this.neo4jService.write(
                `MERGE (c:Company {ticker: $ticker})
                 SET c.name = $name
                 WITH c
                 MATCH (a:Article {id: $articleId})
                 MERGE (a)-[m:MENTIONS]->(c)
                 SET m.relevance = $relevance`,
                {
                  ticker: comp.ticker,
                  name: comp.name,
                  articleId: articleId,
                  relevance: entity.relevance_score
                }
              )
              if (comp.sector) {
                await this.neo4jService.write(
                  `MERGE (s:Sector {slug: $slug})
                   SET s.name = $name
                   WITH s
                   MATCH (c:Company {ticker: $ticker})
                   MERGE (c)-[:BELONGS_TO]->(s)`,
                  {
                    slug: comp.sector.slug,
                    name: comp.sector.name,
                    ticker: comp.ticker
                  }
                )
                // Direct edge Article -> Sector (Impact)
                await this.neo4jService.write(
                  `MATCH (a:Article {id: $articleId})
                   MATCH (s:Sector {slug: $slug})
                   MERGE (a)-[i:IMPACTS]->(s)
                   SET i.sentiment = $sentiment, i.relevance = $relevance`,
                  {
                    articleId: articleId,
                    slug: comp.sector.slug,
                    sentiment: nlp.sentiment_score,
                    relevance: entity.relevance_score
                  }
                )
              }
            }
          }
        } catch (graphErr) {
          this.logger.error(`Graph DB Sync failed for article ${articleId}: ${graphErr instanceof Error ? graphErr.message : String(graphErr)}`)
        }
      }

      // Step 3: Process each entity found in the article
      for (const entity of nlp.entities || []) {
        // Look up in default company universe first
        let company = await this.prisma.company.findUnique({
          where: { ticker: entity.ticker },
        })

        // Auto-create company if it doesn't exist yet
        if (!company) {
          try {
            // Ensure a default sector exists for auto-discovered companies
            const defaultSector = await this.prisma.sector.upsert({
              where: { slug: 'uncategorized' },
              create: { name: 'Uncategorized', slug: 'uncategorized', description: 'Auto-discovered companies' },
              update: {},
            })

            company = await this.prisma.company.create({
              data: {
                ticker: entity.ticker,
                name: entity.name || entity.ticker,
                sectorId: defaultSector.id,
              },
            })
            this.logger.log(`Auto-created company: ${entity.ticker} (${entity.name})`)
          } catch (createErr: any) {
            // Race condition: another worker may have created it
            if (createErr.code === 'P2002') {
              company = await this.prisma.company.findUnique({ where: { ticker: entity.ticker } })
            }
            if (!company) {
              this.logger.warn(`Could not create company ${entity.ticker}: ${createErr.message}`)
              continue
            }
          }
        }

        // Generate signal for this company
        await this.generateSignal(entity, nlp, article, company)

        // Also feed the watchlist signal stream when the ticker is being watched
        const watchlistCompany = await this.prisma.watchlistCompany.findFirst({
          where: { ticker: entity.ticker },
        })
        if (watchlistCompany) {
          await this.generateWatchlistSignal(entity, nlp, article, watchlistCompany)
        }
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
      sentimentScore: entity.sentiment_score ?? nlp.sentiment_score,
      relevance:      entity.relevance_score,
      sourceTrust:    getSourceTrust(article.sourceName),
      novelty:        article.noveltyScore || 0.8,
      velocity:       article.velocityScore || 0.5,
    })

    if (nlp.is_basic_mode) {
      scoreResult.explanation = `[BASIC MODE] ${scoreResult.explanation}`
    }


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
      sentimentScore: entity.sentiment_score ?? nlp.sentiment_score,
      relevance:      entity.relevance_score,
      sourceTrust:    getSourceTrust(article.sourceName),
      novelty:        article.noveltyScore || 0.8,
      velocity:       article.velocityScore || 0.5,
    })

    if (nlp.is_basic_mode) {
      scoreResult.explanation = `[BASIC MODE] ${scoreResult.explanation}`
    }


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

  /**
   * Derive event severity from the NLP event_type and sentiment.
   * This drives the weighted aggregation in overview.service.ts —
   * critical/high events get significantly more weight when computing
   * global market sentiment, so a single bad macro event (e.g. Iran talks,
   * Fed rate shock) actually moves the needle instead of being drowned out.
   */
  private deriveEventSeverity(
    eventType: string,
    sentimentScore: number,
    confidence: number,
  ): string {
    const type = (eventType || '').toLowerCase()

    // Critical: geopolitical crisis, war, sanctions — always market-moving
    const criticalTypes = [
      'geopolitical', 'geopolitical_risk', 'war', 'military', 'sanctions',
      'federal_reserve', 'central_bank', 'rate_decision', 'inflation_shock',
      'market_crash', 'systemic_risk', 'contagion',
    ]
    if (criticalTypes.some(t => type.includes(t))) return 'critical'

    // High: major macro events, regulation, significant earnings surprises
    const highTypes = [
      'macro', 'macro_economic', 'recession', 'bankruptcy', 'default',
      'regulatory', 'sec_investigation', 'fraud', 'ceo_change',
      'earnings_shock', 'guidance_cut', 'merger', 'acquisition', 'ipo',
      'layoffs_major',
    ]
    if (highTypes.some(t => type.includes(t))) return 'high'

    // High if strong negative with high confidence (e.g. missed earnings)
    if (sentimentScore <= -0.5 && confidence >= 0.7) return 'high'

    // Medium: standard earnings, analyst upgrades, routine news
    const mediumTypes = [
      'earnings', 'earnings_beat', 'earnings_miss', 'guidance',
      'analyst_rating', 'product_launch', 'partnership', 'contract',
      'layoffs', 'dividend',
    ]
    if (mediumTypes.some(t => type.includes(t))) return 'medium'

    // Slight sentiment with some confidence
    if (Math.abs(sentimentScore) >= 0.3 && confidence >= 0.6) return 'medium'

    return 'low'
  }
}