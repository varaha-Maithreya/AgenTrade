import { Controller, Get, Post, Body, Query } from '@nestjs/common'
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
    return this.riskService.calculatePositionSize(
      body.ticker?.toUpperCase(),
      body.entryPrice,
      body.stopLoss,
      body.portfolioValue,
    )
  }
}
