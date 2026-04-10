import { Controller, Get, Post, Logger, Query } from '@nestjs/common'
import { IPOService } from './ipo.service'

@Controller('ipo')
export class IPOController {
  private readonly logger = new Logger(IPOController.name)

  constructor(private readonly ipoService: IPOService) {}

  @Post('fetch')
  async fetchIPOs(@Query('days') days?: string) {
    this.logger.log('Manual trigger: fetching IPO calendar')
    const daysAhead = days ? parseInt(days, 10) : 90
    const result = await this.ipoService.fetchAndSaveUpcoming(daysAhead)
    return { message: `Fetched ${result.fetched} events, saved ${result.saved} records`, ...result }
  }

  @Get('upcoming')
  async getUpcomingIPOs() {
    const events = await this.ipoService.getUpcomingIPOs()
    return { count: events.length, events }
  }

  @Get('recent')
  async getRecentIPOs(@Query('limit') limit?: string) {
    const limitNum = limit ? parseInt(limit, 10) : 50
    const events = await this.ipoService.getRecentIPOs(limitNum)
    return { count: events.length, events }
  }
}
