import { Controller, Get, Query } from '@nestjs/common'
import { ScreenerService } from './screener.service'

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
}
