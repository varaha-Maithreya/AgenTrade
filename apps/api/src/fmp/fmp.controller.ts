import { Controller, Get, Query } from '@nestjs/common'
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger'
import { FmpService } from './fmp.service'

@ApiTags('fmp')
@Controller('api/fmp')
export class FmpController {
  constructor(private readonly fmpService: FmpService) {}

  @ApiOperation({ summary: 'FMP integration status' })
  @Get('status')
  getStatus() {
    return {
      configured: this.fmpService.isConfigured(),
      mode: 'stable-api',
    }
  }

  @ApiOperation({ summary: 'FMP real-time quote' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('quote')
  async getQuote(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getQuote(symbol)
  }

  @ApiOperation({ summary: 'FMP short quote' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @Get('quote-short')
  async getQuoteShort(@Query('symbol') symbol: string) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getQuoteShort(symbol)
  }

  @ApiOperation({ summary: 'FMP real-time intraday chart (1min, 5min, 15min, 30min, 1hour, 4hour)' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @ApiQuery({ name: 'interval', required: false, example: '1min' })
  @ApiQuery({ name: 'limit', required: false, example: '390' })
  @Get('chart/realtime')
  async getRealtimeChart(
    @Query('symbol') symbol: string,
    @Query('interval') interval?: string,
    @Query('limit') limit?: string,
  ) {
    if (!symbol) return { error: 'symbol is required' }
    const selectedInterval = interval || '1min'
    const allowed = new Set(['1min', '5min', '15min', '30min', '1hour', '4hour'])
    if (!allowed.has(selectedInterval)) return { error: 'interval must be one of 1min,5min,15min,30min,1hour,4hour' }
    const parsedLimit = limit ? Math.max(1, Math.min(Number.parseInt(limit, 10), 5000)) : undefined
    return this.fmpService.getRealtimeChart(symbol, selectedInterval, parsedLimit)
  }

  @ApiOperation({ summary: 'FMP end-of-day chart (light/full)' })
  @ApiQuery({ name: 'symbol', required: true, example: 'AAPL' })
  @ApiQuery({ name: 'mode', required: false, example: 'full' })
  @ApiQuery({ name: 'from', required: false, example: '2025-01-01' })
  @ApiQuery({ name: 'to', required: false, example: '2026-01-01' })
  @Get('chart/eod')
  async getEodChart(
    @Query('symbol') symbol: string,
    @Query('mode') mode?: 'light' | 'full',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (!symbol) return { error: 'symbol is required' }
    return this.fmpService.getEodChart(symbol, mode === 'light' ? 'light' : 'full', from, to)
  }

  @ApiOperation({ summary: 'FMP full-exchange batch quote' })
  @ApiQuery({ name: 'exchange', required: true, example: 'NASDAQ' })
  @Get('market/batch-exchange-quote')
  async getBatchExchangeQuote(@Query('exchange') exchange: string) {
    if (!exchange) return { error: 'exchange is required' }
    return this.fmpService.getBatchExchangeQuote(exchange)
  }

  @ApiOperation({ summary: 'FMP latest stock news feed' })
  @ApiQuery({ name: 'page', required: false, example: '0' })
  @ApiQuery({ name: 'limit', required: false, example: '50' })
  @Get('news/stock-latest')
  async getStockNewsLatest(@Query('page') page?: string, @Query('limit') limit?: string) {
    const parsedPage = Math.max(0, Number.parseInt(page || '0', 10) || 0)
    const parsedLimit = Math.max(1, Math.min(Number.parseInt(limit || '50', 10) || 50, 250))
    return this.fmpService.getStockNewsLatest(parsedPage, parsedLimit)
  }

  @ApiOperation({ summary: 'Universal FMP stable endpoint proxy' })
  @ApiQuery({ name: 'endpoint', required: true, example: 'quote' })
  @Get('proxy')
  async proxyStableEndpoint(
    @Query('endpoint') endpoint: string,
    @Query() query: Record<string, string>,
  ) {
    if (!endpoint) return { error: 'endpoint is required' }
    const { endpoint: _dropEndpoint, ...rest } = query
    return this.fmpService.proxyStableEndpoint(endpoint, rest)
  }
}
