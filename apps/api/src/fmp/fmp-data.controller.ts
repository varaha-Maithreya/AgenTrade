import { Controller, Get, Query } from '@nestjs/common'
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger'
import { FmpService } from './fmp.service'

@ApiTags('fmp-data')
@Controller('api/fmp')
export class FmpDataController {
  constructor(private readonly fmpService: FmpService) {}

  @ApiOperation({ summary: 'Stock news for a symbol' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @ApiQuery({ name: 'limit', required: false, example: '20' })
  @Get('stock-news')
  async getStockNews(@Query('symbol') symbol: string, @Query('limit') limit?: string) {
    if (!symbol) return { error: 'symbol is required' }
    const parsedLimit = Math.max(1, Math.min(Number.parseInt(limit || '20', 10) || 20, 100))
    return this.fmpService.getStockNews(symbol, parsedLimit)
  }

  @ApiOperation({ summary: 'Company profile' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('profile')
  async getProfile(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getCompanyProfile(symbol)
  }

  @ApiOperation({ summary: 'Stock peers' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('peers')
  async getPeers(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getStockPeers(symbol)
  }

  @ApiOperation({ summary: 'Options chain' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('options-chain')
  async getOptionsChain(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getOptionsChain(symbol)
  }

  @ApiOperation({ summary: 'Key metrics (annual)' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('key-metrics')
  async getKeyMetrics(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getKeyMetrics(symbol)
  }

  @ApiOperation({ summary: 'Analyst estimates' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('analyst-estimates')
  async getAnalystEstimates(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getAnalystEstimates(symbol)
  }

  @ApiOperation({ summary: 'Upgrades/downgrades consensus' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('upgrades-downgrades')
  async getUpgradesDowngrades(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getUpgradesDowngrades(symbol)
  }

  @ApiOperation({ summary: 'Financial growth' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('financial-growth')
  async getFinancialGrowth(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getFinancialGrowth(symbol)
  }

  @ApiOperation({ summary: 'Sector performance' })
  @Get('sector-performance')
  async getSectorPerformance() {
    return this.fmpService.getSectorPerformance()
  }

  @ApiOperation({ summary: 'Market gainers' })
  @Get('screener/gainers')
  async getGainers() {
    return this.fmpService.getGainers()
  }

  @ApiOperation({ summary: 'Market losers' })
  @Get('screener/losers')
  async getLosers() {
    return this.fmpService.getLosers()
  }

  @ApiOperation({ summary: 'Earnings calendar' })
  @ApiQuery({ name: 'from', required: false, example: '2026-04-01' })
  @ApiQuery({ name: 'to', required: false, example: '2026-04-30' })
  @Get('earnings-calendar')
  async getEarningsCalendar(@Query('from') from?: string, @Query('to') to?: string) {
    return this.fmpService.getEarningsCalendar(from, to)
  }
}
