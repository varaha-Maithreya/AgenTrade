import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common'
import { ApiKeyScopeGuard } from '../auth/api-key-scope.guard'
import { ApiKeyScopes } from '../auth/api-key-scopes.decorator'
import { CurrentUser } from '../auth/current-user.decorator'
import { SessionUser } from '../auth/auth.service'
import { SessionAuthGuard } from '../auth/session-auth.guard'
import { PortfolioService } from './portfolio.service'

@Controller('api/portfolio')
@UseGuards(SessionAuthGuard, ApiKeyScopeGuard)
export class PortfolioController {
  constructor(private portfolioService: PortfolioService) {}

  // GET http://localhost:3001/api/portfolio
  @Get()
  @ApiKeyScopes('portfolio:read')
  async getHoldings(@CurrentUser() user: SessionUser) {
    return this.portfolioService.getHoldings(user.id)
  }

  // GET http://localhost:3001/api/portfolio/impact
  @Get('impact')
  @ApiKeyScopes('portfolio:read')
  async getPortfolioImpact(@CurrentUser() user: SessionUser) {
    return this.portfolioService.getPortfolioImpact(user.id)
  }

  // POST http://localhost:3001/api/portfolio
  // Body: { ticker: "NVDA", name: "Nvidia", weight: 0.20, quantity: 10, avgCost: 800 }
  @Post()
  @ApiKeyScopes('portfolio:write')
  async addHolding(@Body() body: {
    ticker:    string
    name?:     string
    weight:    number
    quantity?: number
    avgCost?:  number
    notes?:    string
  }, @CurrentUser() user: SessionUser) {
    return this.portfolioService.addHolding(user.id, body)
  }

  // DELETE http://localhost:3001/api/portfolio/NVDA
  @Delete(':ticker')
  @ApiKeyScopes('portfolio:write')
  async removeHolding(@Param('ticker') ticker: string, @CurrentUser() user: SessionUser) {
    return this.portfolioService.removeHolding(user.id, ticker)
  }
}