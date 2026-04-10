import { Controller, Get, Param } from '@nestjs/common'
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
  async getSector(@Param('slug') slug: string) {
    return this.overviewService.getSectorCompanies(slug)
  }
}