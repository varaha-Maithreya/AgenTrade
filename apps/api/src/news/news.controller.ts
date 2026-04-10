import { Controller, Get, Param, Query } from '@nestjs/common'
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger'
import { NewsService } from './news.service'

@ApiTags('news')
@Controller('api/news')
export class NewsController {
  constructor(private newsService: NewsService) {}

  @ApiOperation({ summary: 'Get financial news articles' })
  @ApiQuery({ name: 'limit', required: false, description: 'Number of articles to return', example: 30 })
  @ApiQuery({ name: 'ticker', required: false, description: 'Filter by stock ticker', example: 'NVDA' })
  @ApiQuery({ name: 'eventType', required: false, description: 'Filter by event type', example: 'earnings' })
  @ApiQuery({ name: 'macroOnly', required: false, description: 'Return only macro news', example: 'false' })
  @Get()
  async getArticles(
    @Query('limit')     limit?:     string,
    @Query('ticker')    ticker?:    string,
    @Query('eventType') eventType?: string,
    @Query('macroOnly') macroOnly?: string,
  ) {
    return this.newsService.getArticles({
      limit:     limit     ? parseInt(limit) : 30,
      ticker:    ticker    || undefined,
      eventType: eventType || undefined,
      macroOnly: macroOnly === 'true',
    })
  }

  @ApiOperation({ summary: 'Get a single news article by ID' })
  @Get(':id')
  async getArticle(@Param('id') id: string) {
    return this.newsService.getArticle(id)
  }
}