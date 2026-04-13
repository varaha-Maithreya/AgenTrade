import { Controller, Get, Query } from '@nestjs/common'
import { SearchService } from './search.service'

@Controller('api/search')
export class SearchController {
  constructor(private searchService: SearchService) {}

  /** GET /api/search?q=tariff+china — search local articles */
  @Get()
  async search(@Query('q') query: string, @Query('limit') limit?: string) {
    if (!query) return { error: 'Query parameter q is required' }
    return this.searchService.searchArticles(query, limit ? parseInt(limit) : 20)
  }

  /** GET /api/search/web?q=NVDA+earnings — search the web */
  @Get('web')
  async webSearch(@Query('q') query: string, @Query('limit') limit?: string) {
    if (!query) return { error: 'Query parameter q is required' }
    return this.searchService.webSearch(query, limit ? parseInt(limit) : 10)
  }

  /** GET /api/search/combined?q=oil+prices — search local + web + synthesis */
  @Get('combined')
  async combinedSearch(@Query('q') query: string, @Query('ticker') ticker?: string) {
    if (!query) return { error: 'Query parameter q is required' }
    return this.searchService.query(query, ticker)
  }
}
