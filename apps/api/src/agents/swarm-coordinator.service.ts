import { Injectable, Logger } from '@nestjs/common'
import { HMMService } from '../quant/hmm.service'
import { QuantService } from '../quant/quant.service'
import { PrismaService } from '../prisma/prisma.service'
import {
  EntryRuleInputs, RuleResult, evaluateTrendRule, trendInputsFromBars,
} from '../trading/decision-rules'

export interface TickerEvaluation extends RuleResult {
  ticker: string
  inputs: EntryRuleInputs
  evaluatedAt: string
}

/**
 * Turns the quant signals (HMM regime, GARCH volatility, trend, volume) into a
 * trade decision with a fixed code rule. This used to ask an LLM to apply the
 * same rule, which made the decision slow, non-repeatable and untestable.
 */
@Injectable()
export class SwarmCoordinatorService {
  private readonly logger = new Logger(SwarmCoordinatorService.name)

  constructor(
    private hmmService: HMMService,
    private quantService: QuantService,
    private prisma: PrismaService,
  ) {}

  async evaluate(ticker: string, holding = false): Promise<TickerEvaluation> {
    const t = ticker.toUpperCase()
    const inputs: EntryRuleInputs = {
      regime: null, volatility: null, longRunVolatility: null,
      close: null, sma200: null, volumeZ: null, volumeRatio: null,
    }

    try {
      const hmm = await this.hmmService.analyze(t)
      const label = String(hmm.currentLabel).toUpperCase()
      inputs.regime = label === 'BULL' || label === 'BEAR' || label === 'NEUTRAL' ? label : null
    } catch (err: any) {
      this.logger.warn(`HMM regime unavailable for ${t}: ${err.message}`)
    }

    try {
      const vol = await this.quantService.getGarchVolatility(t)
      inputs.volatility = vol.annualizedVol
      inputs.longRunVolatility = vol.longRunVol
    } catch (err: any) {
      this.logger.warn(`GARCH volatility unavailable for ${t}: ${err.message}`)
    }

    const bars = (await this.prisma.priceHistory.findMany({
      where: { ticker: t, interval: '1d' },
      orderBy: { date: 'desc' },
      take: 260,
      select: { close: true, volume: true },
    })).reverse().map(b => ({ close: Number(b.close), volume: Number(b.volume) }))
    Object.assign(inputs, trendInputsFromBars(bars))

    const result = evaluateTrendRule(inputs, holding)
    return { ticker: t, inputs, ...result, evaluatedAt: new Date().toISOString() }
  }

  /** Back-compat: TRADE when the rule says BUY for a ticker not currently held. */
  async getConsensus(ticker: string): Promise<'TRADE' | 'HOLD'> {
    const { decision, reasons } = await this.evaluate(ticker, false)
    this.logger.log(`${ticker}: ${decision}. ${reasons.join(' ')}`)
    return decision === 'BUY' ? 'TRADE' : 'HOLD'
  }
}
