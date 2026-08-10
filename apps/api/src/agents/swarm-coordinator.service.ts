import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { HMMService } from '../quant/hmm.service'
import { QuantService } from '../quant/quant.service'
import { GeminiService } from '../llm/gemini.service'
import { TEMPLATES } from '../quant/python-coder.controller'
import axios from 'axios'

@Injectable()
export class SwarmCoordinatorService {
  private readonly logger = new Logger(SwarmCoordinatorService.name)
  private readonly nlpUrl: string

  constructor(
    private hmmService: HMMService,
    private quantService: QuantService,
    private configService: ConfigService,
    private geminiService: GeminiService
  ) {
    this.nlpUrl = this.configService.get<string>('NLP_SERVICE_URL') || 'http://localhost:8000'
  }

  async getConsensus(ticker: string): Promise<'TRADE' | 'HOLD'> {
    this.logger.log(`Fetching signals for ${ticker} to reach consensus...`)

    let regime = 'unknown'
    let regimeDescription = 'No HMM regime available'
    try {
      const hmmResult = await this.hmmService.analyze(ticker)
      regime = hmmResult.currentLabel
      regimeDescription = hmmResult.regimeSummary
    } catch (err: any) {
      this.logger.warn(`Failed to fetch HMM regime for ${ticker}: ${err.message}`)
    }

    let volatility = 'unknown'
    let longRunVol = 'unknown'
    try {
      const volResult = await this.quantService.getGarchVolatility(ticker)
      volatility = volResult.annualizedVol.toFixed(2)
      longRunVol = volResult.longRunVol.toFixed(2)
    } catch (err: any) {
      this.logger.warn(`Failed to fetch GARCH volatility for ${ticker}: ${err.message}`)
    }

    let zScore = 'unknown'
    let volRatio = 'unknown'
    try {
      const template = TEMPLATES.find(t => t.id === 'volume-anomaly')
      if (template) {
        const { data } = await axios.post(
          `${this.nlpUrl}/execute`,
          { code: template.code, context: { ticker } },
          { timeout: 35000 }
        )
        if (data.success && data.result) {
          zScore = data.result.z_score?.toString() || 'unknown'
          volRatio = data.result.vol_ratio?.toString() || 'unknown'
        }
      }
    } catch (err: any) {
      this.logger.warn(`Failed to fetch Z-score anomaly for ${ticker}: ${err.message}`)
    }

    const prompt = `You are the Swarm Coordinator acting as a unified entity that represents both an expert Quant Analyst and an Institutional Trader Advisor.
Your objective is to evaluate the provided mathematical signals for ${ticker} and output EXACTLY "TRADE" or "HOLD" as the final consensus.
No other text is allowed in your response.

Signals:
- HMM Regime: ${regime} (${regimeDescription})
- GARCH Volatility: ${volatility} (Long Run: ${longRunVol})
- Volume Anomaly: Z-Score ${zScore}, Vol Ratio ${volRatio}

If the regime is BULL, volatility is stable or reducing, and there are positive volume anomalies (Z-Score > 2.0 or decent ratio), respond with "TRADE".
Otherwise, if conditions are bearish, highly uncertain, or neutral without a strong catalyst, respond with "HOLD".
`

    try {
      const decision = await this.geminiService.chat([
        { role: 'system', content: prompt }
      ])

      const cleanDecision = decision.trim().toUpperCase()
      if (cleanDecision.includes('TRADE')) return 'TRADE'
      return 'HOLD'
    } catch (err: any) {
      this.logger.error(`LLM Error during consensus: ${err.message}`)
      return 'HOLD'
    }
  }
}
