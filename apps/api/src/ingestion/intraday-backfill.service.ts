import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaService } from '../prisma/prisma.service'
import axios from 'axios'

@Injectable()
export class IntradayBackfillService {
  private readonly logger = new Logger(IntradayBackfillService.name)
  private readonly apiKey: string

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.apiKey = this.config.get<string>('MASSIVE_KEY') || ''
  }

  /**
   * Pulls 1-minute aggregate bars from Polygon.io and saves them to the Postgres DB.
   * This provides the high-frequency training data for the Intraday LightGBM model.
   * @param tickers The targeted universe of liquid stocks (e.g. ['SPY', 'QQQ', 'NVDA'])
   * @param fromDate 'YYYY-MM-DD'
   * @param toDate 'YYYY-MM-DD'
   */
  async runIntradayBackfill(tickers: string[], fromDate: string, toDate: string): Promise<void> {
    if (!this.apiKey) {
      this.logger.error('MASSIVE_KEY is missing from environment variables. Cannot fetch high-frequency data.')
      return
    }

    this.logger.log(`Starting 1-minute high-frequency backfill for ${tickers.length} tickers from ${fromDate} to ${toDate}`)

    for (const ticker of tickers) {
      try {
        await this.fetchAndSaveTickerIntraday(ticker, fromDate, toDate)
      } catch (err) {
        this.logger.error(`Failed to fetch high-frequency data for ${ticker}: ${err instanceof Error ? err.message : String(err)}`)
      }
      // Simple rate limiting sleep (5 API calls per minute if using free tier)
      // Since this is a massive key, we assume 5 per sec max to be safe.
      await new Promise(resolve => setTimeout(resolve, 200))
    }

    this.logger.log('Intraday High-Frequency backfill complete.')
  }

  private async fetchAndSaveTickerIntraday(ticker: string, fromDate: string, toDate: string): Promise<void> {
    // Determine companyId for foreign key relationship
    let company = await this.prisma.company.findUnique({
      where: { ticker: ticker.toUpperCase() }
    })

    if (!company) {
      // Create a dummy company record if it doesn't exist so we can link the PriceHistory
      const sector = await this.prisma.sector.findFirst() // Assume at least one sector exists
      if (!sector) throw new Error("No sectors in DB to assign new company to.")
      company = await this.prisma.company.create({
        data: {
          ticker: ticker.toUpperCase(),
          name: ticker.toUpperCase(),
          sectorId: sector.id
        }
      })
    }

    // Massive v2 aggregates endpoint for 1-minute bars
    const url = `https://api.massive.com/v2/aggs/ticker/${ticker.toUpperCase()}/range/1/minute/${fromDate}/${toDate}?adjusted=true&sort=asc&limit=50000&apiKey=${this.apiKey}`
    
    this.logger.log(`Requesting Massive data for ${ticker}...`)
    const response = await axios.get(url)
    const data = response.data

    if (!data.results || data.results.length === 0) {
      this.logger.warn(`No intraday data returned for ${ticker}.`)
      return
    }

    const priceHistories = data.results.map((bar: any) => ({
      companyId: company!.id,
      ticker: ticker.toUpperCase(),
      interval: '1m',
      date: new Date(bar.t), // t is timestamp in ms
      open: bar.o,
      high: bar.h,
      low: bar.l,
      close: bar.c,
      volume: bar.v,
      vwap: bar.vw,
      source: 'massive.com'
    }))

    // Batch insert using Prisma createMany (ignoring duplicates)
    this.logger.log(`Inserting ${priceHistories.length} 1-minute bars into Postgres for ${ticker}...`)
    
    // We chunk it to avoid exceeding postgres parameter limits (65k)
    const chunkSize = 2000
    for (let i = 0; i < priceHistories.length; i += chunkSize) {
      const chunk = priceHistories.slice(i, i + chunkSize)
      await this.prisma.priceHistory.createMany({
        data: chunk,
        skipDuplicates: true
      })
    }
  }
}
