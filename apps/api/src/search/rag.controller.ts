import { Controller, Post, Get, Body, Param, Query } from '@nestjs/common'
import { RagService } from './rag.service'

@Controller('api/search')
export class RagController {
  constructor(private ragService: RagService) {}

  @Post('semantic')
  async semanticSearch(
    @Body() body: { query: string; limit?: number; ticker?: string },
  ) {
    if (!body.query) {
      return { error: 'Query is required' }
    }
    const results = await this.ragService.semanticSearch(
      body.query,
      body.limit,
      body.ticker,
    )
    return { query: body.query, results, count: results.length }
  }

  @Post('hybrid')
  async hybridSearch(
    @Body() body: { query: string; limit?: number; ticker?: string },
  ) {
    if (!body.query) {
      return { error: 'Query is required' }
    }
    const results = await this.ragService.hybridSearch(
      body.query,
      body.limit,
      body.ticker,
    )
    return { query: body.query, results, count: results.length }
  }

  @Get('similar/:articleId')
  async findSimilarArticles(
    @Param('articleId') articleId: string,
    @Query('limit') limit?: string,
  ) {
    const results = await this.ragService.findSimilarArticles(
      articleId,
      limit ? parseInt(limit) : undefined,
    )
    return { articleId, results, count: results.length }
  }

  @Post('index')
  async indexPendingArticles() {
    const indexed = await this.ragService.indexPendingArticles()
    return { indexed, message: `Indexed ${indexed} articles` }
  }
}
