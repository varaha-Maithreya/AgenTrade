import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { ConfigService } from '@nestjs/config'
import { SwarmCoordinatorService } from '../agents/swarm-coordinator.service'
import { WebullService } from '../webull/webull.service'

@Injectable()
export class TradingLoopWorker {
  private readonly logger = new Logger(TradingLoopWorker.name)

  constructor(
    private readonly swarmCoordinator: SwarmCoordinatorService,
    private readonly configService: ConfigService,
    private readonly webullService: WebullService
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async executeLoop() {
    this.logger.log('Starting Execution Loop iteration...')

    // Zero-Trust Security: fetch PIN securely at runtime
    const pin = this.configService.get<string>('WEBULL_TRADE_PIN')
    if (!pin) {
      this.logger.warn('WEBULL_TRADE_PIN is not configured. Execution loop skipping trade.')
      return
    }

    const testTicker = 'AAPL'
    this.logger.log(`Requesting swarm consensus for ${testTicker}...`)

    const consensus = await this.swarmCoordinator.getConsensus(testTicker)
    this.logger.log(`Swarm consensus reached: ${consensus}`)

    if (consensus === 'TRADE') {
      try {
        const snapshots = await this.webullService.getStockSnapshot([testTicker])
        if (!snapshots || snapshots.length === 0) {
          this.logger.warn(`Could not fetch price snapshot for ${testTicker}`)
          return
        }

        const currentPrice = snapshots[0].lastPrice
        const quantity = Math.floor(10 / currentPrice)

        if (quantity < 1) {
          this.logger.warn(`Price for ${testTicker} ($${currentPrice}) is too high for the $10 micro-account limit. Skipping trade.`)
          return
        }

        const accounts = await this.webullService.getAccounts()
        if (!accounts || accounts.length === 0) {
          this.logger.warn('No Webull accounts available to place order.')
          return
        }

        const accountId = accounts[0].accountId

        const orderParams = {
          symbol: testTicker,
          action: 'BUY',
          order_type: 'Limit',
          quantity: quantity,
          price: currentPrice
        }

        this.logger.log(`Placing Limit order for ${quantity} shares of ${testTicker} at $${currentPrice}...`)
        const result = await this.webullService.placeOrder(accountId, orderParams)

        if (result) {
          this.logger.log(`Order placed successfully: ${JSON.stringify(result)}`)
        } else {
          this.logger.warn('Failed to place order (Webull service returned null).')
        }

      } catch (err: any) {
        this.logger.error(`Error executing trade loop for ${testTicker}: ${err.message}`)
      }
    } else {
      this.logger.log(`Swarm consensus is HOLD. No trades executed for ${testTicker}.`)
    }
  }
}
