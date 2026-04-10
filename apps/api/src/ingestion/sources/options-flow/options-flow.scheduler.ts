import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { OptionsFlowService } from './options-flow.service'
import { PrismaService } from '../../../prisma/prisma.service'

@Injectable()
export class OptionsFlowScheduler {
  private readonly logger = new Logger(OptionsFlowScheduler.name)
  private readonly defaultTickers = ['SPY', 'QQQ', 'IWM', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA']

  constructor(
    private optionsFlowService: OptionsFlowService,
    private prisma: PrismaService,
  ) {}

  @Cron('0 17 * * 1-5')
  async scheduledFetch() {
    this.logger.log('Scheduled options flow fetch starting...')

    const holdings = await this.prisma.portfolioHolding.findMany({ select: { ticker: true } })
    const tickers = [...new Set([...this.defaultTickers, ...holdings.map(h => h.ticker)])]

    let totalFetched = 0
    let totalSaved = 0

    for (const ticker of tickers) {
      try {
        const result = await this.optionsFlowService.fetchAndSave(ticker)
        totalFetched += result.fetched
        totalSaved += result.saved
        this.logger.log(`${ticker}: ${result.fetched} fetched, ${result.saved} saved`)
        await new Promise(resolve => setTimeout(resolve, 500))
      } catch (err) {
        this.logger.error(`Failed to fetch options for ${ticker}: ${err}`)
      }
    }

    this.logger.log(`Options flow fetch complete — ${totalFetched} fetched, ${totalSaved} saved across ${tickers.length} tickers`)
  }
}
