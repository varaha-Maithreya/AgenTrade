import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { ConfigService } from '@nestjs/config'
import { SwarmCoordinatorService } from '../agents/swarm-coordinator.service'

/**
 * Paper-trading loop: asks the agent swarm for a consensus on one ticker each
 * minute and logs the decision. There is no broker integration, so no orders
 * are ever placed.
 *
 * Disabled by default because every iteration spends LLM quota. Enable with
 * TRADING_LOOP_ENABLED=true and choose the ticker with TRADING_LOOP_TICKER.
 */
@Injectable()
export class TradingLoopWorker implements OnModuleInit {
  private readonly logger = new Logger(TradingLoopWorker.name)
  private running = false

  constructor(
    private readonly swarmCoordinator: SwarmCoordinatorService,
    private readonly configService: ConfigService,
  ) {}

  private get enabled(): boolean {
    return String(this.configService.get('TRADING_LOOP_ENABLED') ?? '').toLowerCase() === 'true'
  }

  private get ticker(): string {
    return String(this.configService.get('TRADING_LOOP_TICKER') || 'AAPL').trim().toUpperCase()
  }

  onModuleInit() {
    if (this.enabled) {
      this.logger.log(`Paper trading loop enabled for ${this.ticker} (runs every minute, no live orders).`)
    } else {
      this.logger.log('Paper trading loop disabled. Set TRADING_LOOP_ENABLED=true to enable it.')
    }
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async executeLoop() {
    if (!this.enabled) return
    if (this.running) {
      this.logger.warn('Previous trading loop iteration still running; skipping this tick.')
      return
    }

    this.running = true
    const ticker = this.ticker
    try {
      this.logger.log(`Requesting swarm consensus for ${ticker}...`)
      const consensus = await this.swarmCoordinator.getConsensus(ticker)
      this.logger.log(`Swarm consensus reached: ${consensus}`)

      if (consensus === 'TRADE') {
        this.logger.log(`Paper trade signal for ${ticker}. No broker is connected, so no order was placed.`)
      } else {
        this.logger.log(`Swarm consensus is HOLD. No paper trade for ${ticker}.`)
      }
    } catch (err: any) {
      this.logger.error(`Trading loop iteration failed for ${ticker}: ${err?.message ?? err}`)
    } finally {
      this.running = false
    }
  }
}
