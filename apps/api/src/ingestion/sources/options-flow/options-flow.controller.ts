import { Controller, Get, Post, Logger, Query, Param } from '@nestjs/common'
import { OptionsFlowService } from './options-flow.service'

@Controller('options-flow')
export class OptionsFlowController {
  private readonly logger = new Logger(OptionsFlowController.name)

  constructor(private readonly optionsFlowService: OptionsFlowService) {}

  @Post('fetch')
  async fetchOptionsChain(@Query('ticker') ticker?: string) {
    const symbol = ticker || 'NQ'
    this.logger.log(`Manual trigger: fetching options chain for ${symbol}`)
    const result = await this.optionsFlowService.fetchAndSave(symbol)
    return { message: `Fetched ${result.fetched} contracts, saved ${result.saved} records for ${symbol}`, ...result }
  }

  @Get('chain/:ticker')
  async getOptionsChain(@Param('ticker') ticker: string) {
    const chain = await this.optionsFlowService.getOptionsChain(ticker)
    return { ticker: ticker.toUpperCase(), count: chain.length, chain }
  }

  @Get('put-call-ratio')
  async getPutCallRatio(@Query('ticker') ticker?: string) {
    const ratios = await this.optionsFlowService.getPutCallRatio(ticker)
    return { count: ratios.length, ratios }
  }

  @Get('max-pain/:ticker')
  async getMaxPain(@Param('ticker') ticker: string) {
    const maxPain = await this.optionsFlowService.calculateMaxPain(ticker)
    if (!maxPain) {
      return { ticker: ticker.toUpperCase(), message: 'No options data available' }
    }
    return maxPain
  }

  @Get('iv-surface/:ticker')
  async getIVSurface(@Param('ticker') ticker: string) {
    const surface = await this.optionsFlowService.getImpliedVolatilitySurface(ticker)
    return { ticker: ticker.toUpperCase(), count: surface.length, surface }
  }
}
