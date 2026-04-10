import { Controller, Get, Post, Logger, Query, Param } from '@nestjs/common'
import { FredService } from './fred.service'

@Controller('fred')
export class FredController {
  private readonly logger = new Logger(FredController.name)

  constructor(private readonly fredService: FredService) {}

  @Post('fetch')
  async fetchAllSeries() {
    this.logger.log('Manual trigger: fetching all FRED economic indicators')
    const result = await this.fredService.fetchAndSaveAll()
    return { message: `Fetched ${result.fetched} indicators, saved ${result.saved} records`, ...result }
  }

  @Get('indicators')
  async getLatestIndicators() {
    const indicators = await this.fredService.getLatestIndicators()
    return { count: indicators.length, indicators }
  }

  @Get('indicators/:seriesId')
  async getSeriesHistory(
    @Param('seriesId') seriesId: string,
    @Query('limit') limit?: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 50
    const history = await this.fredService.getSeriesHistory(seriesId, limitNum)
    return { series: seriesId, count: history.length, history }
  }
}
