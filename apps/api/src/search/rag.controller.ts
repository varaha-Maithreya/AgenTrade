import { Controller, Post, Get, Body, Param, Query } from '@nestjs/common'
import { SearchService } from './search.service'

@Controller('api/search')
export class RagController {
  constructor(private searchService: SearchService) {}

  @Post('semantic')
  async semanticSearch(
    @Body() body: { query: string; limit?: number; ticker?: string },
  ) {
    if (!body.query) {
      return { error: 'Query is required' }
    }
    const results = await this.searchService.searchArticles(
      body.query,
      body.limit,
      body.ticker,
    )
    return { query: body.query, results, count: results.length }
  }

  @Post('query')
  async ragQuery(
    @Body() body: { query: string; ticker?: string },
  ) {
    if (!body.query) {
      return { error: 'Query is required' }
    }
    const result = await this.searchService.query(
      body.query,
      body.ticker,
    )
    return result
  }

  @Post('web')
  async webSearch(
    @Body() body: { query: string; limit?: number },
  ) {
    if (!body.query) {
      return { error: 'Query is required' }
    }
    const results = await this.searchService.webSearch(
      body.query,
      body.limit,
    )
    return { query: body.query, results, count: results.length }
  }
}
