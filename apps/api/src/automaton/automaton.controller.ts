import { Controller, Post, Get, Logger, Body } from '@nestjs/common'
import { AutomatonEngine } from './engine.service'

@Controller('api/automaton')
export class AutomatonController {
  private readonly logger = new Logger(AutomatonController.name)

  constructor(private readonly engine: AutomatonEngine) {}

  @Post('pulse')
  async triggerPulse() {
    this.logger.log('Manual Automaton Pulse triggered')
    // Run async so HTTP responds immediately
    void this.engine.pulse()
    return { status: 'Pulse initiated' }
  }

  @Post('debate')
  async triggerDebate(@Body('ticker') ticker: string) {
    if (!ticker) {
      return { error: 'ticker is required' };
    }
    this.logger.log(`Manual Trade Debate triggered for ${ticker}`);
    void this.engine.debateTrade(ticker);
    return { status: `Debate initiated for ${ticker}` };
  }

  @Post('post-mortem')
  async triggerPostMortem(@Body() body: { tradeId: string, ticker: string, outcome: string, transcript: string }) {
    if (!body.tradeId || !body.ticker || !body.outcome || !body.transcript) {
      return { error: 'tradeId, ticker, outcome, and transcript are required' };
    }
    this.logger.log(`Manual Post-Mortem triggered for trade ${body.tradeId}`);
    void this.engine.triggerPostMortem(body.tradeId, body.ticker, body.outcome, body.transcript);
    return { status: `Post-Mortem initiated for trade ${body.tradeId}` };
  }
}
