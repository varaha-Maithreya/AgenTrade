import { Controller, Get, Post, Logger, Query, Param } from '@nestjs/common'
import { DarkPoolService } from './darkpool.service'

@Controller('darkpool')
export class DarkPoolController {
  private readonly logger = new Logger(DarkPoolController.name)

  constructor(private readonly darkPoolService: DarkPoolService) {}

  @Post('fetch')
  async fetchDarkPoolData() {
    this.logger.log('Manual trigger: fetching dark pool data')
    const result = await this.darkPoolService.fetchAndSave()
    return { message: `Fetched ${result.fetched} records, saved ${result.saved}`, ...result }
  }

  @Get(':ticker')
  async getDarkPoolHistory(
    @Param('ticker') ticker: string,
    @Query('limit') limit?: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 90
    const history = await this.darkPoolService.getDarkPoolHistory(ticker, limitNum)
    return { ticker: ticker.toUpperCase(), count: history.length, history }
  }

  @Get('top')
  async getTopDarkPoolActivity(@Query('limit') limit?: string) {
    const limitNum = limit ? parseInt(limit, 10) : 25
    const top = await this.darkPoolService.getTopDarkPoolActivity(limitNum)
    return { count: top.length, top }
  }
}
