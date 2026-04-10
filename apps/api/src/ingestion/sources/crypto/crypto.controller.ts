import { Controller, Get, Post, Logger, Query, Param } from '@nestjs/common'
import { CryptoService } from './crypto.service'

@Controller('crypto')
export class CryptoController {
  private readonly logger = new Logger(CryptoController.name)

  constructor(private readonly cryptoService: CryptoService) {}

  @Post('fetch')
  async fetchCryptoPrices(@Query('limit') limit?: string) {
    this.logger.log('Manual trigger: fetching crypto prices')
    const limitNum = limit ? parseInt(limit, 10) : 50
    const result = await this.cryptoService.fetchAndSave(limitNum)
    return { message: `Fetched ${result.fetched} prices, saved ${result.saved} records`, ...result }
  }

  @Get('prices')
  async getLatestPrices() {
    const prices = await this.cryptoService.getLatestPrices()
    return { count: prices.length, prices }
  }

  @Get(':coinId')
  async getPriceHistory(
    @Param('coinId') coinId: string,
    @Query('limit') limit?: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 100
    const history = await this.cryptoService.getPriceHistory(coinId, limitNum)
    return { coinId, count: history.length, history }
  }

  @Get('top')
  async getTopMovers(@Query('limit') limit?: string) {
    const limitNum = limit ? parseInt(limit, 10) : 10
    const movers = await this.cryptoService.getTopMovers(limitNum)
    return movers
  }
}
