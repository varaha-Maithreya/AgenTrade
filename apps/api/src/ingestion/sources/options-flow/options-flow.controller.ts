import { Controller, Get, Post, Logger, Query, Param } from '@nestjs/common'
import { OptionsFlowService } from './options-flow.service'

@Controller('api/ingestion/options-flow')
export class OptionsFlowController {
  private readonly logger = new Logger(OptionsFlowController.name)

  constructor(private readonly optionsFlowService: OptionsFlowService) {}

  @Post('fetch')
  async fetchOptionsChain(@Query('ticker') ticker?: string) {
    const symbol = ticker || 'SPY'
    this.logger.log(`Manual trigger: fetching options chain for ${symbol}`)
    const saved = await this.optionsFlowService.fetchAndSave(symbol)
    return { message: `Saved ${saved} high-volume option records for ${symbol}`, saved }
  }

  @Get('chain/:ticker')
  async getOptionsChain(@Param('ticker') ticker: string) {
    const chain = await this.optionsFlowService.getOptionsChain(ticker)
    return { ticker: ticker.toUpperCase(), count: chain.length, chain }
  }

  @Get('put-call-ratio/:ticker')
  async getPutCallRatio(@Param('ticker') ticker: string) {
    const ratio = await this.optionsFlowService.getPutCallRatio(ticker)
    return ratio
  }

  @Get('max-pain/:ticker')
  async getMaxPain(@Param('ticker') ticker: string) {
    const maxPain = await this.optionsFlowService.calculateMaxPain(ticker)
    return maxPain
  }

  @Get('iv-surface/:ticker')
  async getIVSurface(@Param('ticker') ticker: string) {
    const surface = await this.optionsFlowService.getImpliedVolatilitySurface(ticker)
    return { ticker: ticker.toUpperCase(), count: surface.length, surface }
  }
}
