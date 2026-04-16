import { Controller, Get, Param, Query } from '@nestjs/common'
import { OverviewService } from './overview.service'

@Controller('api/overview')
export class OverviewController {
  constructor(private overviewService: OverviewService) {}

  // GET http://localhost:3001/api/overview
  @Get()
  async getOverview() {
    return this.overviewService.getOverview()
  }

  // GET http://localhost:3001/api/overview/sector/technology
  @Get('sector/:slug')
  async getSector(
    @Param('slug') slug: string,
    @Query('mode') mode?: 'static' | 'dynamic',
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? Math.max(1, Math.min(Number.parseInt(limit, 10) || 20, 100)) : undefined
    return this.overviewService.getSectorCompanies(slug, mode, parsedLimit)
  }
}