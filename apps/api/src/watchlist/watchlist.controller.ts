import { Controller, Get, Post, Delete, Body, Param, Query } from '@nestjs/common'
import { WatchlistService } from './watchlist.service'
import { EntryExitService } from '../entryexit/entryexit.service'
import { PriceService } from '../prices/price.service'

@Controller('api/watchlist')
export class WatchlistController {
  constructor(
    private watchlistService: WatchlistService,
    private entryExitService: EntryExitService,
    private priceService: PriceService,
  ) {}

  // GET http://localhost:3001/api/watchlist
  @Get()
  async getThemes() {
    return this.watchlistService.getThemes()
  }

  // GET http://localhost:3001/api/watchlist/signals
  @Get('signals')
  async getSignals(@Query('limit') limit?: string) {
    return this.watchlistService.getWatchlistSignals(
      limit ? parseInt(limit) : 20
    )
  }

  // POST http://localhost:3001/api/watchlist/themes
  // Body: { name: "AI Shovels", description: "...", emoji: "🔧" }
  @Post('themes')
  async createTheme(@Body() body: {
    name:         string
    description?: string
    emoji?:       string
  }) {
    return this.watchlistService.createTheme(body)
  }

  // DELETE http://localhost:3001/api/watchlist/themes/:id
  @Delete('themes/:id')
  async deleteTheme(@Param('id') id: string) {
    return this.watchlistService.deleteTheme(id)
  }

  // POST http://localhost:3001/api/watchlist/companies
  // Body: { ticker: "SMCI", name: "Super Micro Computer", themeId: "...", thesis: "Builds AI servers" }
  @Post('companies')
  async addCompany(@Body() body: {
    ticker:       string
    name:         string
    themeId?:     string
    thesis?:      string
    targetPrice?: number
    exchange?:    string
    country?:     string
  }) {
    // JIT Ingestion
    await this.priceService.ensurePriceData(body.ticker.toUpperCase())

    return this.watchlistService.addCompany(body)
  }

  // DELETE http://localhost:3001/api/watchlist/companies/:ticker
  @Delete('companies/:ticker')
  async removeCompany(@Param('ticker') ticker: string) {
    return this.watchlistService.removeCompany(ticker)
  }

  // GET http://localhost:3001/api/watchlist/entry-exit/:ticker
  // Returns auto-calculated entry/exit points for a ticker
  @Get('entry-exit/:ticker')
  async getEntryExit(@Param('ticker') ticker: string) {
    // JIT Ingestion
    await this.priceService.ensurePriceData(ticker.toUpperCase())

    return this.entryExitService.calculate(ticker)
  }
}