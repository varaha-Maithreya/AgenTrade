import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common'
import { ApiKeyScopeGuard } from '../auth/api-key-scope.guard'
import { ApiKeyScopes } from '../auth/api-key-scopes.decorator'
import { CurrentUser } from '../auth/current-user.decorator'
import { SessionUser } from '../auth/auth.service'
import { SessionAuthGuard } from '../auth/session-auth.guard'
import { WatchlistService } from './watchlist.service'
import { EntryExitService } from '../entryexit/entryexit.service'
import { PriceService } from '../prices/price.service'

@Controller('api/watchlist')
@UseGuards(SessionAuthGuard, ApiKeyScopeGuard)
export class WatchlistController {
  constructor(
    private watchlistService: WatchlistService,
    private entryExitService: EntryExitService,
    private priceService: PriceService,
  ) {}

  // GET http://localhost:3001/api/watchlist
  @Get()
  @ApiKeyScopes('watchlist:read')
  async getThemes(@CurrentUser() user: SessionUser) {
    return this.watchlistService.getThemes(user.id)
  }

  // GET http://localhost:3001/api/watchlist/signals
  @Get('signals')
  @ApiKeyScopes('watchlist:read')
  async getSignals(@CurrentUser() user: SessionUser, @Query('limit') limit?: string) {
    return this.watchlistService.getWatchlistSignals(
      user.id,
      limit ? parseInt(limit) : 20
    )
  }

  // POST http://localhost:3001/api/watchlist/themes
  // Body: { name: "AI Shovels", description: "...", emoji: "🔧" }
  @Post('themes')
  @ApiKeyScopes('watchlist:write')
  async createTheme(@Body() body: {
    name:         string
    description?: string
    emoji?:       string
  }, @CurrentUser() user: SessionUser) {
    return this.watchlistService.createTheme(user.id, body)
  }

  // DELETE http://localhost:3001/api/watchlist/themes/:id
  @Delete('themes/:id')
  @ApiKeyScopes('watchlist:write')
  async deleteTheme(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    return this.watchlistService.deleteTheme(user.id, id)
  }

  // POST http://localhost:3001/api/watchlist/companies
  // Body: { ticker: "SMCI", name: "Super Micro Computer", themeId: "...", thesis: "Builds AI servers" }
  @Post('companies')
  @ApiKeyScopes('watchlist:write')
  async addCompany(@Body() body: {
    ticker:       string
    name:         string
    themeId?:     string
    thesis?:      string
    targetPrice?: number
    exchange?:    string
    country?:     string
  }, @CurrentUser() user: SessionUser) {
    // JIT Ingestion
    await this.priceService.ensurePriceData(body.ticker.toUpperCase())

    return this.watchlistService.addCompany(user.id, body)
  }

  // DELETE http://localhost:3001/api/watchlist/companies/:ticker
  @Delete('companies/:ticker')
  @ApiKeyScopes('watchlist:write')
  async removeCompany(@Param('ticker') ticker: string, @CurrentUser() user: SessionUser) {
    return this.watchlistService.removeCompany(user.id, ticker)
  }

  // GET http://localhost:3001/api/watchlist/entry-exit/:ticker
  // Returns auto-calculated entry/exit points for a ticker
  @Get('entry-exit/:ticker')
  @ApiKeyScopes('watchlist:read')
  async getEntryExit(@Param('ticker') ticker: string) {
    // JIT Ingestion
    await this.priceService.ensurePriceData(ticker.toUpperCase())

    return this.entryExitService.calculate(ticker)
  }
}