import { Controller, Get, Post, Body, BadRequestException } from '@nestjs/common'
import { RiskService } from './risk.service'

@Controller('api/risk')
export class RiskController {
  constructor(private riskService: RiskService) {}

  /** GET /api/risk — full risk dashboard */
  @Get()
  async getRiskDashboard() {
    return this.riskService.getRiskDashboard()
  }

  /** POST /api/risk/position-size — calculate optimal position size */
  @Post('position-size')
  async calculatePositionSize(@Body() body: {
    ticker: string
    entryPrice: number
    stopLoss: number
    portfolioValue: number
  }) {
    const ticker = typeof body?.ticker === 'string' ? body.ticker.trim().toUpperCase() : ''
    const entryPrice = Number(body?.entryPrice)
    const stopLoss = Number(body?.stopLoss)
    const portfolioValue = Number(body?.portfolioValue)
    if (!ticker) throw new BadRequestException('ticker is required')
    for (const [name, value] of [['entryPrice', entryPrice], ['stopLoss', stopLoss], ['portfolioValue', portfolioValue]] as const) {
      if (!Number.isFinite(value) || value <= 0) {
        throw new BadRequestException(`${name} must be a positive number`)
      }
    }
    return this.riskService.calculatePositionSize(ticker, entryPrice, stopLoss, portfolioValue)
  }
}
