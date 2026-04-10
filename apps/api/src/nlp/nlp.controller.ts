import { Controller, Post, Get, Param, Query, Body, Logger } from '@nestjs/common'
import { SummarizationService } from './summarization.service'
import { EntityLinkingService } from './entity-linking.service'
import { TopicClusteringService } from './topic-clustering.service'

@Controller('api/nlp')
export class NlpController {
  private readonly logger = new Logger(NlpController.name)

  constructor(
    private summarizationService: SummarizationService,
    private entityLinkingService: EntityLinkingService,
    private topicClusteringService: TopicClusteringService,
  ) {}

  /**
   * POST /api/nlp/summarize/:articleId
   * Summarize a single article. Returns the generated summary.
   */
  @Post('summarize/:articleId')
  async summarizeArticle(@Param('articleId') articleId: string) {
    try {
      const summary = await this.summarizationService.summarizeArticle(articleId)
      const fullSummary = await this.summarizationService.getArticleSummary(articleId)
      return {
        articleId,
        summary,
        ...fullSummary,
      }
    } catch (err: any) {
      this.logger.error(`Failed to summarize article ${articleId}: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * GET /api/nlp/summary/:articleId
   * Get an existing summary for an article.
   */
  @Get('summary/:articleId')
  async getSummary(@Param('articleId') articleId: string) {
    const summary = await this.summarizationService.getArticleSummary(articleId)
    if (!summary) {
      return { articleId, summary: null, message: 'No summary available. Use POST to generate one.' }
    }
    return summary
  }

  /**
   * GET /api/nlp/digest
   * Get today's market digest. Optionally pass a date query param.
   */
  @Get('digest')
  async getDigest(@Query('date') dateParam?: string) {
    try {
      const date = dateParam ? new Date(dateParam) : new Date()
      const digest = await this.summarizationService.generateDigest(date)
      return {
        date: date.toISOString().split('T')[0],
        digest,
        generatedAt: new Date().toISOString(),
      }
    } catch (err: any) {
      this.logger.error(`Failed to generate digest: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * POST /api/nlp/entities/link/:articleId
   * Link entities for an article.
   */
  @Post('entities/link/:articleId')
  async linkEntities(@Param('articleId') articleId: string) {
    try {
      const count = await this.entityLinkingService.linkEntities(articleId)
      return { articleId, entitiesLinked: count }
    } catch (err: any) {
      this.logger.error(`Failed to link entities for article ${articleId}: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * GET /api/nlp/entities/:ticker
   * Get entity graph for a ticker.
   */
  @Get('entities/:ticker')
  async getEntityGraph(@Param('ticker') ticker: string) {
    try {
      const graph = await this.entityLinkingService.getEntityGraph(ticker.toUpperCase())
      return graph
    } catch (err: any) {
      this.logger.error(`Failed to get entity graph for ${ticker}: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * POST /api/nlp/topics/cluster
   * Trigger topic clustering.
   */
  @Post('topics/cluster')
  async clusterTopics(@Body() body?: { numTopics?: number }) {
    try {
      const numTopics = body?.numTopics || 10
      const topics = await this.topicClusteringService.clusterArticles(numTopics)
      return { topics, totalTopics: topics.length }
    } catch (err: any) {
      this.logger.error(`Failed to cluster topics: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * GET /api/nlp/topics
   * List current topics.
   */
  @Get('topics')
  async getTopics(@Query('limit') limit?: string) {
    try {
      const topics = await this.topicClusteringService.getTopics(limit ? parseInt(limit) : 20)
      return { topics, total: topics.length }
    } catch (err: any) {
      this.logger.error(`Failed to get topics: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * GET /api/nlp/topics/:topicId
   * Get topic details and articles.
   */
  @Get('topics/:topicId')
  async getTopicArticles(@Param('topicId') topicId: string) {
    try {
      const articles = await this.topicClusteringService.getTopicArticles(topicId)
      return { topicId, articles, totalArticles: articles.length }
    } catch (err: any) {
      this.logger.error(`Failed to get articles for topic ${topicId}: ${err.message}`)
      return { error: err.message }
    }
  }
}
