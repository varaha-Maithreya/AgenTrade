import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron, CronExpression } from '@nestjs/schedule'
import axios from 'axios'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class InsiderService {
  private readonly logger = new Logger(InsiderService.name)

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  // Run every day at 9am — SEC filings are usually published overnight
  @Cron('0 9 * * 1-5')
  async refreshInsiderData() {
    this.logger.log('Fetching insider transactions...')
    const companies = await this.prisma.company.findMany({
      where: { isActive: true },
      select: { ticker: true, name: true },
      take: 50, // free tier limit per day
    })

    for (const company of companies) {
      try {
        await this.fetchInsiderTransactions(company.ticker, company.name)
        await new Promise(r => setTimeout(r, 500))
      } catch (err) {
        this.logger.warn(`Insider fetch failed for ${company.ticker}: ${err.message}`)
      }
    }
  }

  async fetchInsiderTransactions(ticker: string, companyName: string) {
    const key = this.config.get('FMP_KEY')
    if (!key) return

    // FMP stable insider-trading/search endpoint — correct path (not /insider-trading)
    const { data } = await axios.get(
      'https://financialmodelingprep.com/stable/insider-trading/search',
      {
        params:  { symbol: ticker, limit: 100, apikey: key },
        timeout: 8000,
      }
    )

    if (!Array.isArray(data) || data.length === 0) return

    // Only process last 90 days
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)

    for (const tx of data) {
      const txDate = new Date(tx.transactionDate)
      if (txDate < cutoff) continue

      // Only care about open market buys (P) and sells (S/F) — skip grants/exercises
      const txType = this.classifyTransaction(tx.transactionType, tx.acquisitionOrDisposition)
      if (!txType) continue

      const sharesAbs = Math.abs(tx.securitiesTransacted || 0)
      if (sharesAbs === 0) continue

      // Skip if already exists
      const existing = await this.prisma.insiderTransaction.findFirst({
        where: {
          ticker,
          insiderName:     tx.reportingName,
          transactionDate: txDate,
          shares:          sharesAbs,
        },
      })
      if (existing) continue

      const price      = tx.price && tx.price > 0 ? tx.price : null
      const totalValue = price && sharesAbs ? sharesAbs * price : null

      await this.prisma.insiderTransaction.create({
        data: {
          ticker,
          companyName,
          insiderName:      tx.reportingName  || 'Unknown',
          insiderTitle:     tx.typeOfOwner    || 'Unknown',
          relationship:     tx.directOrIndirect === 'D' ? 'direct' : 'indirect',
          transactionType:  txType,
          shares:           sharesAbs,
          pricePerShare:    price,
          totalValue:       totalValue,
          transactionDate:  txDate,
          filingDate:       new Date(tx.filingDate || tx.transactionDate),
          sharesOwnedAfter: tx.securitiesOwned || null,
          isOpenMarket:     txType === 'buy' || txType === 'sell',
          source:           'fmp',
        },
      })
    }
  }

  private classifyTransaction(txType: string, disposition?: string): string | null {
    // FMP uses full strings: "P-Purchase", "S-Sale", "F-InKind", "M-Exempt", etc.
    // Open market purchase
    if (txType === 'P-Purchase') return 'buy'
    // Open market sale
    if (txType === 'S-Sale') return 'sell'
    // Tax withholding / payment of exercise (effectively a sell)
    if (txType === 'F-InKind' && disposition === 'D') return 'sell'
    // Everything else (M-Exempt=exercise, A=grant, G=gift, etc.) is noise
    return null
  }

  async getInsiderActivity(ticker: string, days = 90) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

    let transactions = await this.prisma.insiderTransaction.findMany({
      where:   { ticker, transactionDate: { gte: since } },
      orderBy: { transactionDate: 'desc' },
      take:    20,
    })

    // On-demand fetch if DB has no data for this ticker yet
    if (transactions.length === 0) {
      try {
        await this.fetchInsiderTransactions(ticker, ticker)
        transactions = await this.prisma.insiderTransaction.findMany({
          where:   { ticker, transactionDate: { gte: since } },
          orderBy: { transactionDate: 'desc' },
          take:    20,
        })
      } catch (err) {
        this.logger.warn(`[INSIDER] On-demand fetch failed for ${ticker}: ${err.message}`)
      }
    }

    // Summarise the activity
    const buys  = transactions.filter(t => t.transactionType === 'buy')
    const sells = transactions.filter(t => t.transactionType === 'sell')

    const totalBuyValue  = buys.reduce((sum, t) => sum + (Number(t.totalValue)  || 0), 0)
    const totalSellValue = sells.reduce((sum, t) => sum + (Number(t.totalValue) || 0), 0)

    // Insider sentiment score
    // Pure buying with no selling = very bullish
    // Heavy selling = bearish
    let insiderScore = 50 // neutral default
    if (buys.length > 0 || sells.length > 0) {
      const totalValue  = totalBuyValue + totalSellValue
      const buyRatio    = totalValue > 0 ? totalBuyValue / totalValue : 0.5
      insiderScore      = Math.round(buyRatio * 100)
    }

    const sentiment =
      insiderScore >= 70 ? 'bullish' :
      insiderScore <= 30 ? 'bearish' : 'neutral'

    // Find the most notable trade (largest open market buy)
    const biggestBuy = buys
      .filter(t => t.isOpenMarket)
      .sort((a, b) => Number(b.totalValue) - Number(a.totalValue))[0] || null

    return {
      ticker,
      transactions,
      summary: {
        buyCount:       buys.length,
        sellCount:      sells.length,
        totalBuyValue:  Math.round(totalBuyValue),
        totalSellValue: Math.round(totalSellValue),
        insiderScore,
        sentiment,
        biggestBuy: biggestBuy ? {
          name:        biggestBuy.insiderName,
          title:       biggestBuy.insiderTitle,
          shares:      biggestBuy.shares,
          value:       biggestBuy.totalValue,
          date:        biggestBuy.transactionDate,
        } : null,
        interpretation: this.interpretActivity(buys, sells, totalBuyValue, totalSellValue),
      },
    }
  }

  private interpretActivity(
    buys: any[], sells: any[],
    buyValue: number, sellValue: number,
  ): string {
    if (buys.length === 0 && sells.length === 0) {
      return 'No insider activity in the last 90 days.'
    }

    if (buys.length > 0 && sells.length === 0) {
      const topBuyer = buys[0]
      return `Insiders buying only — no selling. ${topBuyer.insiderTitle} ${topBuyer.insiderName} purchased ${topBuyer.shares.toLocaleString()} shares. Bullish signal.`
    }

    if (sells.length > 0 && buys.length === 0) {
      return `Insiders selling only — no buying. $${(sellValue / 1000000).toFixed(1)}M in total sales. Monitor carefully.`
    }

    if (buyValue > sellValue * 2) {
      return `Net insider buying — $${(buyValue / 1000000).toFixed(1)}M bought vs $${(sellValue / 1000000).toFixed(1)}M sold. Moderately bullish.`
    }

    if (sellValue > buyValue * 2) {
      return `Net insider selling — $${(sellValue / 1000000).toFixed(1)}M sold vs $${(buyValue / 1000000).toFixed(1)}M bought. Caution warranted.`
    }

    return `Mixed insider activity — $${(buyValue / 1000000).toFixed(1)}M bought, $${(sellValue / 1000000).toFixed(1)}M sold. Neutral signal.`
  }

  // Get stocks with the most significant insider buying recently
  async getTopInsiderBuying(limit = 10) {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

    const topBuys = await this.prisma.insiderTransaction.groupBy({
      by:      ['ticker', 'companyName'],
      where:   {
        transactionType: 'buy',
        isOpenMarket:    true,
        transactionDate: { gte: since },
      },
      _sum:    { totalValue: true, shares: true },
      _count:  { id: true },
      orderBy: { _sum: { totalValue: 'desc' } },
      take:    limit,
    })

    return topBuys.map(t => ({
      ticker:      t.ticker,
      companyName: t.companyName,
      buyCount:    t._count.id,
      totalShares: t._sum.shares,
      totalValue:  t._sum.totalValue,
    }))
  }
}