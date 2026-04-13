import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  DefaultValuePipe,
  ParseIntPipe,
} from '@nestjs/common'
import { WebullService } from './webull.service'
import { WebullAuthService } from './webull-auth.service'
import { WebullRagService } from './webull-rag.service'
import { WebullRuntimeConfigService } from './webull-runtime-config.service'

@Controller('api/webull')
export class WebullController {
  constructor(
    private readonly webull: WebullService,
    private readonly auth: WebullAuthService,
    private readonly rag: WebullRagService,
    private readonly runtimeConfig: WebullRuntimeConfigService,
  ) {}

  // ─── Status ───────────────────────────────────────────────────────────────

  @Get('status')
  getStatus() {
    return this.webull.getStatus()
  }

  @Post('runtime-config')
  async setRuntimeConfig(
    @Body()
    body: {
      appKey: string
      appSecret: string
      oauthClientId?: string
      oauthClientSecret?: string
      oauthRedirectUri?: string
      environment?: 'prod' | 'uat'
    },
  ) {
    await this.runtimeConfig.setConfig(body)
    return { success: true }
  }

  @Post('runtime-config/clear')
  async clearRuntimeConfig() {
    await this.runtimeConfig.clearConfig()
    return { success: true }
  }

  // ─── Account ─────────────────────────────────────────────────────────────

  @Get('accounts')
  async getAccounts() {
    return this.webull.getAccounts()
  }

  @Get('balance')
  async getBalance(@Query('accountId') accountId: string) {
    return this.webull.getBalance(accountId)
  }

  @Get('positions')
  async getPositions(@Query('accountId') accountId: string) {
    return this.webull.getPositions(accountId)
  }

  @Get('portfolio')
  async getPortfolio() {
    return this.webull.getPortfolioSummary()
  }

  // ─── Market Data ─────────────────────────────────────────────────────────

  /**
   * GET /api/webull/snapshot?symbols=AAPL,MSFT
   * Pass symbols as a comma-separated query string.
   */
  @Get('snapshot')
  async getSnapshot(@Query('symbols') symbols: string) {
    const list = symbols
      ? symbols.split(',').map(s => s.trim()).filter(Boolean)
      : []
    return this.webull.getStockSnapshot(list)
  }

  /**
   * GET /api/webull/bars?symbol=AAPL&timespan=d&count=30
   */
  @Get('bars')
  async getBars(
    @Query('symbol') symbol: string,
    @Query('timespan', new DefaultValuePipe('d')) timespan: string,
    @Query('count', new DefaultValuePipe(30), ParseIntPipe) count: number,
  ) {
    return this.webull.getHistoricalBars(symbol, timespan, count)
  }

  // ─── Orders ───────────────────────────────────────────────────────────────

  @Get('orders')
  async getOrders(@Query('accountId') accountId: string) {
    return this.webull.getOpenOrders(accountId)
  }

  // ─── Auth / 2FA ───────────────────────────────────────────────────────────

  @Post('auth/token')
  async createToken() {
    const token = await this.auth.createToken()
    return { token }
  }

  @Get('auth/token/check')
  async checkToken(@Query('token') token: string) {
    return this.auth.checkToken(token)
  }

  // ─── OAuth Connect ────────────────────────────────────────────────────────

  @Get('auth/oauth/connect')
  async getOAuthConnect(@Query('redirectUri') redirectUri?: string) {
    const url = await this.auth.getOAuthAuthorizationUrlAsync(redirectUri)
    return { url }
  }

  @Post('auth/oauth/token')
  async exchangeOAuthToken(
    @Body('code') code: string,
    @Body('redirectUri') redirectUri?: string,
  ) {
    return this.auth.getOAuthToken(code, redirectUri)
  }

  @Get('docs/search')
  searchDocs(@Query('q') q: string) {
    return this.rag.search(q || '')
  }
}
