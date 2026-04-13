import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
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

  @Cron(CronExpression.EVERY_DAY_AT_5PM)
  async scheduledFetch() {
    this.logger.log('Scheduled options flow fetch starting...')

    const holdings = await this.prisma.portfolioHolding.findMany({ select: { ticker: true } })
    const tickers = [...new Set([...this.defaultTickers, ...holdings.map(h => h.ticker)])]

    let totalSaved = 0

    for (const ticker of tickers) {
      try {
        const saved = await this.optionsFlowService.fetchAndSave(ticker)
        totalSaved += saved
        this.logger.log(`${ticker}: ${saved} options saved`)
        await new Promise(resolve => setTimeout(resolve, 500))
      } catch (err: any) {
        this.logger.error(`Failed to fetch options for ${ticker}: ${err.message}`)
      }
    }

    this.logger.log(`Options flow fetch complete — ${totalSaved} records saved across ${tickers.length} tickers`)
  }
}
