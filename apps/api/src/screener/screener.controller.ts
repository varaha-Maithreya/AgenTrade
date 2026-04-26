import { Controller, Get, Query } from '@nestjs/common'
import { ScreenerService, VolatilityUniverse } from './screener.service'

@Controller('api/screener')
export class ScreenerController {
  constructor(private service: ScreenerService) {}

  @Get('gainers')
  getGainers(@Query('limit') limit?: string) {
    return this.service.getGainers(limit ? parseInt(limit) : 10)
  }

  @Get('losers')
  getLosers(@Query('limit') limit?: string) {
    return this.service.getLosers(limit ? parseInt(limit) : 10)
  }

  @Get('volume')
  getVolume(@Query('limit') limit?: string) {
    return this.service.getHighVolume(limit ? parseInt(limit) : 10)
  }

  @Get('52w-highs')
  get52wHighs(@Query('limit') limit?: string) {
    return this.service.get52wHighs(limit ? parseInt(limit) : 10)
  }

  @Get('52w-lows')
  get52wLows(@Query('limit') limit?: string) {
    return this.service.get52wLows(limit ? parseInt(limit) : 10)
  }

  @Get('analyst-picks')
  getAnalystPicks(@Query('limit') limit?: string) {
    return this.service.getAnalystPicks(limit ? parseInt(limit) : 10)
  }

  @Get('dividend')
  getHighDividend(@Query('limit') limit?: string) {
    return this.service.getHighDividend(limit ? parseInt(limit) : 10)
  }

  @Get('earnings')
  getEarnings(@Query('limit') limit?: string) {
    return this.service.getUpcomingEarnings(limit ? parseInt(limit) : 10)
  }

  @Get('high-iv')
  getHighIV(@Query('limit') limit?: string) {
    return this.service.getHighIV(limit ? parseInt(limit) : 10)
  }

  @Get('options-volume')
  getOptionsVolume(@Query('limit') limit?: string) {
    return this.service.getHighOptionsVolume(limit ? parseInt(limit) : 10)
  }

  @Get('highest-volatility')
  getHighestVolatility(@Query('limit') limit?: string, @Query('universe') universe?: VolatilityUniverse) {
    const clampedLimit = limit ? Math.max(1, Math.min(parseInt(limit, 10) || 10, 100)) : 10
    const selectedUniverse: VolatilityUniverse =
      universe === 'most-active' || universe === 'gainers-losers' || universe === 'combined'
        ? universe
        : 'combined'
    return this.service.getHighestVolatility(clampedLimit, selectedUniverse)
  }

  @Get('premarket')
  getPreMarketMovers(@Query('limit') limit?: string) {
    return this.service.getPreMarketMovers(limit ? parseInt(limit) : 10)
  }

  @Get('afterhours')
  getAfterHoursMovers(@Query('limit') limit?: string) {
    return this.service.getAfterHoursMovers(limit ? parseInt(limit) : 10)
  }

  @Get('premarket-volume')
  getMostActivePreMarket(@Query('limit') limit?: string) {
    return this.service.getMostActivePreMarket(limit ? parseInt(limit) : 10)
  }

  @Get('afterhours-volume')
  getMostActiveAfterHours(@Query('limit') limit?: string) {
    return this.service.getMostActiveAfterHours(limit ? parseInt(limit) : 10)
  }
}
