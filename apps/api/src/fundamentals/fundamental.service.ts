import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron, CronExpression } from '@nestjs/schedule'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'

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
      } catch (err: any) {
        this.logger.warn(`Fundamentals failed for ${company.ticker}: ${err.message}`)
      }
    }
  }

  async fetchFundamentals(companyId: string, ticker: string, sectorSlug: string) {
    // Use stable key-metrics endpoint
    const { data } = await axios.get(
      'https://financialmodelingprep.com/stable/key-metrics',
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

  async getExpandedFundamentals(ticker: string) {
    if (!this.key) return null
    try {
      const [
        quoteRes,
        profileRes,
        keyMetricsRes,
        growthRes,
        ratingRes,
        instRes,
        insiderRes,
      ] = await Promise.all([
        axios.get(`https://financialmodelingprep.com/api/v3/quote/${ticker}?apikey=${this.key}`),
        axios.get(`https://financialmodelingprep.com/api/v3/profile/${ticker}?apikey=${this.key}`),
        axios.get(`https://financialmodelingprep.com/api/v3/key-metrics-ttm/${ticker}?limit=1&apikey=${this.key}`),
        axios.get(`https://financialmodelingprep.com/api/v3/financial-growth/${ticker}?period=quarter&limit=1&apikey=${this.key}`),
        axios.get(`https://financialmodelingprep.com/api/v3/analyst-estimates/${ticker}?period=quarter&limit=1&apikey=${this.key}`),
        axios.get(`https://financialmodelingprep.com/api/v3/institutional-ownership/${ticker}?limit=1&apikey=${this.key}`).catch(() => ({ data: [] })),
        axios.get(`https://financialmodelingprep.com/api/v3/insider-transactions/${ticker}?limit=1&apikey=${this.key}`).catch(() => ({ data: [] })),
      ])

      const quote = quoteRes?.data?.[0] ?? {}
      const profile = profileRes?.data?.[0] ?? {}
      const keyMetrics = keyMetricsRes?.data?.[0] ?? {}
      const growth = growthRes?.data?.[0] ?? {}
      const rating = ratingRes?.data?.[0] ?? {}
      const inst = Array.isArray(instRes?.data) ? instRes.data[0] : instRes?.data ?? {}
      const insider = Array.isArray(insiderRes?.data) ? insiderRes.data[0] : insiderRes?.data ?? {}

      return {
        pe: quote?.pe ?? null,
        forwardPe: keyMetrics?.forwardPE ?? keyMetrics?.forwardPe ?? null,
        peg: keyMetrics?.pegRatio ?? null,
        ps: keyMetrics?.priceToSalesRatioTTM ?? null,
        pb: keyMetrics?.pbRatioTTM ?? null,
        pc: keyMetrics?.priceToOperatingCashFlowsRatioTTM ?? null,
        pfcf: keyMetrics?.pfcfRatioTTM ?? null,
        dividendYield: profile?.lastDiv ?? null,
        payoutRatio: keyMetrics?.payoutRatioTTM ?? null,
        epsTtm: quote?.eps ?? null,
        epsNextQ: rating?.estimatedEpsAvg ?? null,
        epsThisY: growth?.epsgrowth ?? null,
        epsNextY: null,
        epsNext5Y: null,
        epsPast3_5Y: null,
        salesPast3_5Y: null,
        epsSurprise: null,
        salesSurprise: null,
        insiderOwn: profile?.insiderOwn ?? null,
        insiderTrans: null,
        instOwn: inst?.ownershipPercent ?? inst?.percentOwnership ?? null,
        instTrans: null,
        roa: keyMetrics?.roaTTM ?? null,
        roe: keyMetrics?.roeTTM ?? null,
        roic: keyMetrics?.roicTTM ?? null,
        grossMargin: keyMetrics?.grossMarginTTM ?? null,
        operMargin: keyMetrics?.operatingMarginTTM ?? null,
        profitMargin: keyMetrics?.netProfitMarginTTM ?? null,
        dividendGrowth3_5Y: null,
        shsOutstand: quote?.sharesOutstanding ?? null,
        shsFloat: profile?.sharesOutstanding ?? null,
        shortFloat: null,
        shortRatio: null,
        shortInterest: null,
        debtEq: keyMetrics?.debtToEquityTTM ?? null,
        ltDebtEq: keyMetrics?.debtToEquityTTM ?? null,
        perfWeek: null,
        perfMonth: null,
        perfQuarter: null,
        perfHalfY: null,
        perfYTD: null,
        perfYear: null,
        perf3Y: null,
        perf5Y: null,
        perf10Y: null,
        volatility: null,
        atr14: null,
        rsi14: null,
        sma20: null,
        sma50: null,
        sma200: null,
        marketCap: quote?.marketCap ?? null,
        income: keyMetrics?.operatingIncomeTTM ?? null,
        sales: keyMetrics?.revenueTTM ?? null,
        bookSh: keyMetrics?.bookValuePerShareTTM ?? null,
        cashSh: keyMetrics?.cashPerShareTTM ?? null,
        dividendEst: null,
        dividendTtm: profile?.lastDiv ?? null,
        dividendExDate: profile?.lastDivDate ?? null,
        quickRatio: keyMetrics?.quickRatioTTM ?? null,
        currentRatio: keyMetrics?.currentRatioTTM ?? null,
        epsQq: growth?.epsgrowth ?? null,
        salesQq: growth?.revenueGrowth ?? null,
        employees: profile?.fullTimeEmployees ?? null,
        IPO: profile?.ipoDate ?? null,
        enterpriseValue: keyMetrics?.enterpriseValueTTM ?? null,
        evEbitda: keyMetrics?.enterpriseValueOverEBITDATTM ?? null,
        evSales: keyMetrics?.evToSalesTTM ?? null,
        epsYyTtm: null,
        salesYyTtm: null,
        recom: rating?.rating ?? null,
        targetPrice: rating?.targetPrice ?? null,
        beta: profile?.beta ?? null,
        relVolume: quote?.volume && quote?.avgVolume ? quote.volume / quote.avgVolume : null,
        avgVolume: quote?.avgVolume ?? null,
        optionShort: null,
        price: quote?.price ?? null,
        trades: null,
        volume: quote?.volume ?? null,
        change: quote?.changesPercentage ?? null,
      }
    } catch (err: any) {
      this.logger.error(`Failed fetching Expanded Fundamentals for ${ticker}: ${err?.message ?? err}`)
      return null
    }
  }
}
