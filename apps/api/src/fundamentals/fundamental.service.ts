import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron, CronExpression } from '@nestjs/schedule'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'

const FMP_BASE = 'https://financialmodelingprep.com/api'

@Injectable()
export class FundamentalService {
  private readonly logger = new Logger(FundamentalService.name)
  private key: string

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    this.key = this.config.get('FMP_KEY') || ''
  }

  async ensureFundamentalsData(ticker: string) {
    const existing = await this.prisma.fundamentalData.findUnique({ where: { ticker } })
    const aWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    
    if (!existing || existing.fetchedAt < aWeekAgo) {
      const company = await this.prisma.company.findUnique({ 
        where: { ticker },
        include: { sector: true }
      })
      if (company) {
        await this.fetchFundamentals(company.id, ticker, company.sector.slug)
      }
    }
  }

  @Cron(CronExpression.EVERY_WEEK)
  async refreshFundamentals() {
    this.logger.log('Refreshing fundamentals via FMP...')
    const companies = await this.prisma.company.findMany({
      where:   { isActive: true },
      include: { sector: true },
    })

    for (const company of companies) {
      try {
        await this.fetchFundamentals(company.id, company.ticker, company.sector.slug)
        await new Promise(r => setTimeout(r, 300))
      } catch (err) {
        this.logger.warn(`Fundamentals failed for ${company.ticker}: ${err.message}`)
      }
    }
  }

  async fetchFundamentals(companyId: string, ticker: string, sectorSlug: string) {
  // New stable endpoint for key metrics
  const { data } = await axios.get(
  `https://financialmodelingprep.com/stable/key-metrics`,
  {
    params:  { symbol: ticker, limit: 1, apikey: this.key },
    timeout: 8000,
  }
)

  const m = data?.[0]
  if (!m) return

  const peRatio       = m.peRatio           || null
  const pbRatio       = m.pbRatio           || null
  const psRatio       = m.priceToSalesRatio || null
  const eps           = m.netIncomePerShare  || null
  const profitMargin  = m.netProfitMargin   || null
  const roe           = m.roe               || null
  const revenueGrowth = m.revenueGrowth     || null

  const sectorPeAvg  = await this.getSectorPeAverage(sectorSlug)
  const peVsSector   = peRatio && sectorPeAvg
    ? (peRatio / sectorPeAvg) - 1 : null

  const valuationScore = this.computeValuationScore({
    peRatio, peVsSector, revenueGrowth, profitMargin,
  })

  await this.prisma.fundamentalData.upsert({
    where:  { ticker },
    create: {
      companyId, ticker,
      peRatio, pbRatio, psRatio, eps,
      revenueGrowthYoy: revenueGrowth,
      profitMargin, returnOnEquity: roe,
      sectorPeAvg, peVsSector,
      valuationScore,
    },
    update: {
      peRatio, pbRatio, psRatio, eps,
      revenueGrowthYoy: revenueGrowth,
      profitMargin, returnOnEquity: roe,
      sectorPeAvg, peVsSector,
      valuationScore,
      fetchedAt: new Date(),
    },
  })
}

  private async getSectorPeAverage(sectorSlug: string): Promise<number | null> {
    const rows = await this.prisma.fundamentalData.findMany({
      where:  { peRatio: { not: null }, company: { sector: { slug: sectorSlug } } },
      select: { peRatio: true },
    })
    const valid = rows.map(r => r.peRatio).filter((p): p is number => p !== null && p > 0 && p < 200)
    if (valid.length === 0) return null
    return valid.reduce((a, b) => a + b, 0) / valid.length
  }

  private computeValuationScore(inputs: any): number {
    let score = 50
    if (inputs.peVsSector !== null) {
      if      (inputs.peVsSector < -0.30) score += 25
      else if (inputs.peVsSector < -0.15) score += 15
      else if (inputs.peVsSector < 0)     score += 8
      else if (inputs.peVsSector > 0.50)  score -= 25
      else if (inputs.peVsSector > 0.25)  score -= 15
      else if (inputs.peVsSector > 0)     score -= 5
    }
    if (inputs.revenueGrowth !== null) {
      if      (inputs.revenueGrowth > 20) score += 15
      else if (inputs.revenueGrowth > 10) score += 8
      else if (inputs.revenueGrowth < 0)  score -= 15
    }
    return Math.max(0, Math.min(100, score))
  }

  async getFundamentals(ticker: string) {
    return this.prisma.fundamentalData.findUnique({ where: { ticker } })
  }
}