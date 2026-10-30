import { BadRequestException, Body, Controller, Get, Param, Post } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { PaperAccountService } from './paper-account.service'
import { TradingLoopWorker } from '../workers/trading-loop.worker'
import { SwarmCoordinatorService } from '../agents/swarm-coordinator.service'
import { equityOf } from './risk-guard'

@ApiTags('trading')
@Controller('api/trading')
export class TradingController {
  constructor(
    private readonly account: PaperAccountService,
    private readonly loop: TradingLoopWorker,
    private readonly coordinator: SwarmCoordinatorService,
  ) {}

  @ApiOperation({ summary: 'Paper account, risk limits and the last loop run' })
  @Get('status')
  async status() {
    const state = await this.account.get()
    const prices = Object.fromEntries(Object.values(state.positions).map(p => [p.ticker, p.avgPrice]))
    return {
      mode: 'paper',
      loopEnabled: this.loop.enabled,
      tickers: this.loop.tickers,
      limits: this.account.limits,
      equityAtCost: equityOf(state, prices),
      account: { ...state, orders: state.orders.slice(-50).reverse() },
      lastRun: this.loop.lastRun,
    }
  }

  @ApiOperation({ summary: 'Run the trend rule for one ticker without trading' })
  @Get('evaluate/:ticker')
  async evaluate(@Param('ticker') ticker: string) {
    const state = await this.account.get()
    const t = ticker.toUpperCase()
    return this.coordinator.evaluate(t, Boolean(state.positions[t]))
  }

  @ApiOperation({ summary: 'Turn the kill switch on or off. On blocks all new buys and rule exits; stop losses still run.' })
  @Post('kill-switch')
  async killSwitch(@Body() body: { on: boolean }) {
    if (typeof body?.on !== 'boolean') throw new BadRequestException('Body must be { "on": true | false }')
    try {
      const s = await this.account.setKillSwitch(body.on)
      return { killSwitch: s.killSwitch }
    } catch (err: any) {
      throw new BadRequestException(err.message)
    }
  }

  @ApiOperation({ summary: 'Run one loop pass now (stops + rule check), paper only' })
  @Post('run')
  async run() {
    return this.loop.runOnce({ forceRules: true })
  }

  @ApiOperation({ summary: 'Reset the paper account with fresh cash; clears the drawdown halt' })
  @Post('reset')
  async reset(@Body() body: { startingCash?: number }) {
    return this.account.reset(Number(body?.startingCash) || undefined)
  }
}
