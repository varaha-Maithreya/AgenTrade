import { Controller, Get, Param, Query } from '@nestjs/common'
import { KnowledgeService } from './knowledge.service'

@Controller('api/knowledge')
export class KnowledgeController {
  constructor(private knowledgeService: KnowledgeService) {}

  @Get('context/:ticker')
  async getTickerContext(@Param('ticker') ticker: string) {
    return this.knowledgeService.getTickerContext(ticker)
  }

  @Get('search')
  async searchKnowledge(@Query('q') q: string) {
    if (!q || q.trim().length === 0) return []
    return this.knowledgeService.searchKnowledge(q.trim())
  }

  @Get('stats')
  async getStats() {
    return this.knowledgeService.getStats()
  }
}
