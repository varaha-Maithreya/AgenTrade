import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { ConfigService } from '@nestjs/config'
import { SwarmCoordinatorService, TickerEvaluation } from '../agents/swarm-coordinator.service'
import { PaperAccountService, nyDate } from '../trading/paper-account.service'
import { PriceService } from '../prices/price.service'
import { PrismaService } from '../prisma/prisma.service'
import { accountHalts, sizePosition, triggeredStops } from '../trading/risk-guard'
import { ResearchService } from '../research/research.service'

export interface LoopRunSummary {
  at: string
  equity: number
  stopsHit: string[]
  evaluations: TickerEvaluation[]
  orders: { side: string; ticker: string; shares: number; status: string; notes: string[] }[]
  skipped?: string
}

/**
 * Paper-trading loop. Every 15 minutes during US market hours it marks the
 * paper account to market and enforces stop losses. Once a day, in the last
 * half hour of the session, it runs the trend rule on each ticker and places
 * paper orders through the risk guard (position sizing, daily loss limit,
 * drawdown halt, kill switch). It never contacts a broker.
 *
 * Before any buy it runs a history check (see preTradeBlocks): the rule must
 * have held up on that ticker over 10 years, and proven cues must not be negative.
 *
 * Disabled by default. Enable with TRADING_LOOP_ENABLED=true and choose
 * tickers with TRADING_LOOP_TICKERS=SPY,QQQ (or TRADING_LOOP_TICKER=SPY).
 */
@Injectable()
export class TradingLoopWorker implements OnModuleInit {
  private readonly logger = new Logger(TradingLoopWorker.name)
  private running = false
  private lastRuleDay: string | null = null
  lastRun: LoopRunSummary | null = null

  constructor(
    private readonly coordinator: SwarmCoordinatorService,
    private readonly account: PaperAccountService,
    private readonly prices: PriceService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly research: ResearchService,
  ) {}

  /** The pre-trade history check is on unless TRADING_GATE_ENABLED=false. */
  get gateEnabled(): boolean {
    return String(this.configService.get('TRADING_GATE_ENABLED') ?? 'true').toLowerCase() !== 'false'
  }

  /**
   * Reasons not to open a new position, from history rather than today's rule:
   * the trend rule must have held up over 10 years on this ticker, and any
   * sentiment or hidden cues the signal lab has proven must not point down.
   */
  async preTradeBlocks(ticker: string): Promise<string[]> {
    if (!this.gateEnabled) return []
    const blocks: string[] = []
    try {
      const gate = await this.research.gate(ticker)
      if (!gate.pass) blocks.push(`History check failed: ${gate.reasons.join(' ')}`)
      const cues = await this.research.cuesFor(ticker)
      if (cues?.stance === 'negative') blocks.push(`Proven cues point down (score ${cues.score}).`)
    } catch (err: any) {
      blocks.push(`History check could not run: ${err?.message ?? err}`)
    }
    return blocks
  }

  get enabled(): boolean {
    return String(this.configService.get('TRADING_LOOP_ENABLED') ?? '').toLowerCase() === 'true'
  }

  get tickers(): string[] {
    const raw = String(this.configService.get('TRADING_LOOP_TICKERS') || this.configService.get('TRADING_LOOP_TICKER') || 'SPY')
    return [...new Set(raw.split(',').map(t => t.trim().toUpperCase()).filter(Boolean))]
  }

  onModuleInit() {
    if (this.enabled) {
      this.logger.log(`Paper trading loop enabled for ${this.tickers.join(', ')} (paper only, no broker orders).`)
    } else {
      this.logger.log('Paper trading loop disabled. Set TRADING_LOOP_ENABLED=true to enable it.')
    }
  }

  @Cron('*/15 9-16 * * 1-5', { timeZone: 'America/New_York' })
  async scheduledTick() {
    if (!this.enabled || !this.isMarketOpen()) return
    await this.runOnce()
  }

  private nyMinutes(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
    const h = Number(parts.find(p => p.type === 'hour')?.value)
    const m = Number(parts.find(p => p.type === 'minute')?.value)
    return h * 60 + m
  }

  private isMarketOpen() {
    const mins = this.nyMinutes()
    return mins >= 9 * 60 + 30 && mins <= 16 * 60
  }

  private async latestPrice(ticker: string): Promise<number | null> {
    try {
      await this.prices.ensurePriceData(ticker)
      const quote = await this.prices.getLatestQuote(ticker)
      if (quote?.price && quote.price > 0) return Number(quote.price)
    } catch (err: any) {
      this.logger.warn(`Quote unavailable for ${ticker}: ${err?.message ?? err}`)
    }
    const bar = await this.prisma.priceHistory.findFirst({
      where: { ticker, interval: '1d' }, orderBy: { date: 'desc' }, select: { close: true },
    })
    return bar ? Number(bar.close) : null
  }

  /** One pass of the loop. `forceRules` runs the daily rule check now instead of waiting for the close. */
  async runOnce(opts: { forceRules?: boolean } = {}): Promise<LoopRunSummary> {
    if (this.running) {
      return { at: new Date().toISOString(), equity: 0, stopsHit: [], evaluations: [], orders: [], skipped: 'Previous run still in progress.' }
    }
    this.running = true
    const summary: LoopRunSummary = { at: new Date().toISOString(), equity: 0, stopsHit: [], evaluations: [], orders: [] }
    try {
      const state = await this.account.get()
      const universe = [...new Set([...this.tickers, ...Object.keys(state.positions)])]
      const prices: Record<string, number> = {}
      for (const t of universe) {
        const p = await this.latestPrice(t)
        if (p != null) prices[t] = p
      }

      let { equity } = await this.account.mark(prices)

      // Stops are checked on every run, and always allowed to execute
      for (const pos of triggeredStops(state, prices)) {
        const { order } = await this.account.submit({ side: 'SELL', ticker: pos.ticker, shares: pos.shares, price: prices[pos.ticker], reason: 'stop' }, prices)
        summary.stopsHit.push(pos.ticker)
        summary.orders.push(order)
      }

      const today = nyDate()
      const ruleWindow = this.nyMinutes() >= 15 * 60 + 30
      if (opts.forceRules || (ruleWindow && this.lastRuleDay !== today)) {
        this.lastRuleDay = today

        for (const ticker of this.tickers) {
          const held = state.positions[ticker]
          const evaluation = await this.coordinator.evaluate(ticker, Boolean(held))
          summary.evaluations.push(evaluation)
          const price = prices[ticker]
          if (!price) continue

          if (evaluation.decision === 'SELL' && held) {
            const { order } = await this.account.submit({ side: 'SELL', ticker, shares: held.shares, price, reason: 'rule' }, prices)
            summary.orders.push(order)
          } else if (evaluation.decision === 'BUY' && !held) {
            equity = (await this.account.mark(prices)).equity
            const halts = accountHalts(state, equity, this.account.limits)
            if (halts.length) {
              summary.orders.push({ side: 'BUY', ticker, shares: 0, status: 'rejected', notes: halts })
              continue
            }
            const blocks = await this.preTradeBlocks(ticker)
            if (blocks.length) {
              summary.orders.push({ side: 'BUY', ticker, shares: 0, status: 'rejected', notes: blocks })
              continue
            }
            const shares = sizePosition(equity, state.cash, price * 1.001, this.account.limits)
            if (shares < 1) {
              summary.orders.push({ side: 'BUY', ticker, shares: 0, status: 'rejected', notes: ['Position size rounds to zero shares.'] })
              continue
            }
            const { order } = await this.account.submit({ side: 'BUY', ticker, shares, price, reason: 'rule' }, prices)
            summary.orders.push(order)
          }
        }
      }

      summary.equity = (await this.account.mark(prices)).equity
    } catch (err: any) {
      this.logger.error(`Trading loop run failed: ${err?.message ?? err}`)
      summary.skipped = `Run failed: ${err?.message ?? err}`
    } finally {
      this.running = false
    }
    this.lastRun = summary
    return summary
  }
}
