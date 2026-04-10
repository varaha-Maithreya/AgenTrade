import { Controller, Get, Post, Delete, Body, Param } from '@nestjs/common'
import { PortfolioService } from './portfolio.service'

@Controller('api/portfolio')
export class PortfolioController {
  constructor(private portfolioService: PortfolioService) {}

  // GET http://localhost:3001/api/portfolio
  @Get()
  async getHoldings() {
    return this.portfolioService.getHoldings()
  }

  // GET http://localhost:3001/api/portfolio/impact
  @Get('impact')
  async getPortfolioImpact() {
    return this.portfolioService.getPortfolioImpact()
  }

  // POST http://localhost:3001/api/portfolio
  // Body: { ticker: "NVDA", name: "Nvidia", weight: 0.20, quantity: 10, avgCost: 800 }
  @Post()
  async addHolding(@Body() body: {
    ticker:    string
    name?:     string
    weight:    number
    quantity?: number
    avgCost?:  number
    notes?:    string
  }) {
    return this.portfolioService.addHolding(body)
  }

  // DELETE http://localhost:3001/api/portfolio/NVDA
  @Delete(':ticker')
  async removeHolding(@Param('ticker') ticker: string) {
    return this.portfolioService.removeHolding(ticker)
  }
}