import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'
import { RegressionService } from '../quant/regression.service'
import { HMMService } from '../quant/hmm.service'
import { RegimeSwitchingService } from '../quant/regime-switching.service'

interface AgentResult {
  agent: string
  analysis: string
  confidence: number
  recommendation: string
}

@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name)

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
    private regressionService: RegressionService,
    private hmmService: HMMService,
    private regimeService: RegimeSwitchingService,
  ) {}

  async multiAgentAnalysis(ticker: string): Promise<MultiAgentResult> {
    this.logger.log(`Starting multi-agent analysis for ${ticker}`)

    const data = await this.gatherTickerData(ticker)

    const [analystResult, riskResult, macroResult, contrarianResult] = await Promise.all([
      this.runAgent('analyst', ticker, data),
      this.runAgent('risk', ticker, data),
      this.runAgent('macro', ticker, data),
      this.runAgent('contrarian', ticker, data),
    ])

    const synthesis = await this.synthesize(ticker, [
      analystResult, riskResult, macroResult, contrarianResult,
    ])

    const result: MultiAgentResult = {
      ticker,
      agents: [analystResult, riskResult, macroResult, contrarianResult],
      synthesis,
      consensus: this.computeConsensus([analystResult, riskResult, macroResult, contrarianResult]),
      timestamp: new Date().toISOString(),
    }

    await this.prisma.causalChain.create({
      data: {
        eventTitle: `Multi-agent analysis: ${ticker}`,
        eventType: 'multi_agent',
        severity: 'medium',
        headline: synthesis.slice(0, 200),
        causalSteps: JSON.stringify(result.agents.map(a => ({ agent: a.agent, recommendation: a.recommendation }))),
        sectorImpacts: '[]',
        portfolioExposure: '{}',
        watchlistTickers: JSON.stringify([ticker]),
        keyRisks: JSON.stringify(result.agents.filter(a => a.agent === 'risk').map(a => a.analysis.slice(0, 200))),
        timeHorizon: 'medium-term',
        rawResponse: JSON.stringify(result),
        analyzedAt: new Date(),
      },
    })

    return result
  }

  async symbolicAnalysis(ticker: string): Promise<SymbolicResult> {
    const data = await this.gatherTickerData(ticker)
    const rules: { rule: string; signal: string; triggered: boolean; detail: string }[] = []

    if (data.technical?.rsi14) {
      const rsi = Number(data.technical.rsi14)
      if (rsi > 70) rules.push({ rule: 'RSI_OVERBOUGHT', signal: 'SELL', triggered: true, detail: `RSI at ${rsi.toFixed(1)} — overbought territory` })
      else if (rsi < 30) rules.push({ rule: 'RSI_OVERSOLD', signal: 'BUY', triggered: true, detail: `RSI at ${rsi.toFixed(1)} — oversold, potential bounce` })
      else rules.push({ rule: 'RSI_NEUTRAL', signal: 'HOLD', triggered: false, detail: `RSI at ${rsi.toFixed(1)} — neutral zone` })
    }

    if (data.technical?.macd != null && data.technical?.macdSignal != null) {
      const macdDiff = Number(data.technical.macd) - Number(data.technical.macdSignal)
      if (macdDiff > 0.5) rules.push({ rule: 'MACD_BULLISH_CROSS', signal: 'BUY', triggered: true, detail: 'MACD above signal line — bullish momentum' })
      else if (macdDiff < -0.5) rules.push({ rule: 'MACD_BEARISH_CROSS', signal: 'SELL', triggered: true, detail: 'MACD below signal line — bearish momentum' })
    }

    if (data.technical?.sma20 && data.technical?.sma50) {
      const sma20 = Number(data.technical.sma20)
      const sma50 = Number(data.technical.sma50)
      if (sma20 > sma50 * 1.02) rules.push({ rule: 'GOLDEN_CROSS', signal: 'BUY', triggered: true, detail: `SMA20 (${sma20.toFixed(2)}) above SMA50 (${sma50.toFixed(2)})` })
      else if (sma20 < sma50 * 0.98) rules.push({ rule: 'DEATH_CROSS', signal: 'SELL', triggered: true, detail: `SMA20 (${sma20.toFixed(2)}) below SMA50 (${sma50.toFixed(2)})` })
    }

    if (data.technical?.volumeRatio) {
      const vol = Number(data.technical.volumeRatio)
      if (vol > 2.0) rules.push({ rule: 'VOLUME_SPIKE', signal: 'ALERT', triggered: true, detail: `Volume ${vol.toFixed(1)}x average — unusual activity` })
    }

    if (data.insider) {
      const buys = data.insider.filter((t: any) => t.transactionType === 'buy').length
      const sells = data.insider.filter((t: any) => t.transactionType === 'sell').length
      if (buys > sells + 2) rules.push({ rule: 'INSIDER_BUYING', signal: 'BUY', triggered: true, detail: `${buys} insider buys vs ${sells} sells — strong conviction` })
      else if (sells > buys + 2) rules.push({ rule: 'INSIDER_SELLING', signal: 'SELL', triggered: true, detail: `${sells} insider sells vs ${buys} buys — insiders exiting` })
    }

    if (data.technical?.bbUpper && data.technical?.bbLower && data.quote?.price) {
      const price = Number(data.quote.price)
      const upper = Number(data.technical.bbUpper)
      const lower = Number(data.technical.bbLower)
      if (price > upper) rules.push({ rule: 'BB_BREAKOUT_UP', signal: 'BUY', triggered: true, detail: `Price above upper Bollinger Band — breakout` })
      else if (price < lower) rules.push({ rule: 'BB_BREAKOUT_DOWN', signal: 'SELL', triggered: true, detail: `Price below lower Bollinger Band — breakdown` })
    }

    if (data.multifactor?.finalScore) {
      const score = Number(data.multifactor.finalScore)
      if (score >= 75) rules.push({ rule: 'MF_STRONG_BUY', signal: 'BUY', triggered: true, detail: `Multi-factor score ${score.toFixed(0)} — strong buy` })
      else if (score <= 30) rules.push({ rule: 'MF_STRONG_SELL', signal: 'SELL', triggered: true, detail: `Multi-factor score ${score.toFixed(0)} — strong sell` })
    }

    if (data.signals?.length && data.quote?.changePct) {
      const avgSentiment = data.signals.reduce((a: number, s: any) => a + Number(s.sentimentComponent), 0) / data.signals.length
      const priceChange = Number(data.quote.changePct)
      if (avgSentiment > 0.3 && priceChange < -2) {
        rules.push({ rule: 'SENTIMENT_PRICE_DIVERGENCE', signal: 'BUY', triggered: true, detail: 'Positive news sentiment but price declining — potential opportunity' })
      } else if (avgSentiment < -0.3 && priceChange > 2) {
        rules.push({ rule: 'SENTIMENT_PRICE_DIVERGENCE', signal: 'SELL', triggered: true, detail: 'Negative news sentiment but price rising — potential risk' })
      }
    }

    const triggered = rules.filter(r => r.triggered)
    const buySignals = triggered.filter(r => r.signal === 'BUY').length
    const sellSignals = triggered.filter(r => r.signal === 'SELL').length
    const overallSignal = buySignals > sellSignals ? 'BUY' : sellSignals > buySignals ? 'SELL' : 'HOLD'

    return {
      ticker,
      rules,
      triggeredCount: triggered.length,
      buySignals,
      sellSignals,
      overallSignal,
      confidence: triggered.length > 0 ? Math.min(Math.abs(buySignals - sellSignals) / triggered.length, 1) : 0,
    }
  }

  private async gatherTickerData(ticker: string) {
    const [quote, technical, fundamental, multifactor, signals, insider, regression, hmm, regime] = await Promise.all([
      this.prisma.stockQuote.findFirst({ where: { ticker }, orderBy: { fetchedAt: 'desc' } }),
      this.prisma.technicalAnalysis.findFirst({ where: { ticker }, orderBy: { computedAt: 'desc' } }),
      this.prisma.fundamentalData.findFirst({ where: { ticker }, orderBy: { fetchedAt: 'desc' } }),
      this.prisma.multiFactorScore.findFirst({ where: { ticker }, orderBy: { computedAt: 'desc' } }),
      this.prisma.signal.findMany({ where: { ticker, generatedAt: { gte: new Date(Date.now() - 86400000) } }, orderBy: { score: 'desc' }, take: 5 }),
      this.prisma.insiderTransaction.findMany({ where: { ticker }, orderBy: { filingDate: 'desc' }, take: 10 }),
      this.regressionService.forecast(ticker, 90, 30).catch(() => null),
      this.hmmService.analyze(ticker, 252, 2).catch(() => null),
      this.regimeService.detectRegimes({ ticker, lookbackDays: 252 }).catch(() => null),
    ])
    return { quote, technical, fundamental, multifactor, signals, insider, regression, hmm, regime }
  }

  private async runAgent(role: string, ticker: string, data: any): Promise<AgentResult> {
    const prompts: Record<string, string> = {
      analyst: `You are a senior equity analyst. Analyze ${ticker} based on this data and give a clear BUY/HOLD/SELL with reasoning.
Technical: RSI=${data.technical?.rsi14}, MACD=${data.technical?.macdLine}/${data.technical?.macdSignal}, SMA20=${data.technical?.sma20}, SMA50=${data.technical?.sma50}
Fundamental: P/E=${data.fundamental?.peRatio}, RevGrowth=${data.fundamental?.revenueGrowth}, Margin=${data.fundamental?.profitMargin}
Multi-Factor Score: ${data.multifactor?.finalScore} (${data.multifactor?.label})
Quant Insights: OLS Trend=${data.regression?.predictedTrend}, HMM State=${data.hmm?.currentState}, Regime=${data.regime?.currentRegime}
Price: ${data.quote?.price}, Change: ${data.quote?.changePercent}%
Recent signals: ${data.signals?.map((s: any) => `${s.label}(${s.score})`).join(', ')}
Be concise. 3-4 sentences max.`,

      risk: `You are a risk manager. For ${ticker}, assess:
1. Position sizing risk (what % of portfolio max?)
2. Stop loss placement
3. Downside scenario
Technical: RSI=${data.technical?.rsi14}, BB Upper=${data.technical?.bollingerUpper}, BB Lower=${data.technical?.bollingerLower}
Volume ratio: ${data.technical?.volumeRatio}
Price: ${data.quote?.price}
Give specific numbers. 3-4 sentences.`,

      macro: `You are a macro strategist. How do current macro conditions affect ${ticker}?
Consider: Fed policy, geopolitical risks, sector rotation, commodity prices.
Sector peers signals: ${data.signals?.length || 0} signals in last 24h
Event types detected: ${[...new Set(data.signals?.map((s: any) => s.eventType) || [])].join(', ')}
Be specific to ${ticker}'s sector exposure. 3-4 sentences.`,

      contrarian: `You are a contrarian analyst. Challenge the consensus on ${ticker}.
Multi-Factor Score: ${data.multifactor?.finalScore} (${data.multifactor?.label})
Sentiment: ${data.signals?.length ? (data.signals.reduce((a: number, s: any) => a + Number(s.sentiment), 0) / data.signals.length).toFixed(2) : 'N/A'}
What could go wrong if the consensus is BUY? What could go right if it's SELL?
Be the devil's advocate. 3-4 sentences.`,
    }

    try {
      const text = await this.gemini.generate(prompts[role] || prompts.analyst, { temperature: 0.4, maxTokens: 500 })
      const rec = text.toLowerCase().includes('buy') ? 'BUY' :
                  text.toLowerCase().includes('sell') ? 'SELL' : 'HOLD'

      return { agent: role, analysis: text, confidence: 0.7, recommendation: rec }
    } catch (err: any) {
      return { agent: role, analysis: `Agent unavailable: ${err.message}`, confidence: 0, recommendation: 'N/A' }
    }
  }

  private async synthesize(ticker: string, agentResults: AgentResult[]): Promise<string> {
    const summaries = agentResults.map(a =>
      `[${a.agent.toUpperCase()} AGENT — ${a.recommendation}]: ${a.analysis}`
    ).join('\n\n')

    try {
      const text = await this.gemini.generate(`You are the chief investment officer. Synthesize these analyst opinions on ${ticker} into a final recommendation:

${summaries}

Give:
1. Final verdict: BUY / HOLD / SELL
2. Confidence: HIGH / MEDIUM / LOW
3. Key thesis (2 sentences)
4. Biggest risk (1 sentence)
5. Suggested position size (% of portfolio)`, { temperature: 0.2, maxTokens: 500 })

      return text || 'Synthesis unavailable'
    } catch {
      return 'Synthesis unavailable — LLM offline'
    }
  }

  private computeConsensus(results: AgentResult[]): string {
    const votes = { BUY: 0, SELL: 0, HOLD: 0 }
    for (const r of results) {
      if (r.recommendation in votes) votes[r.recommendation as keyof typeof votes]++
    }
    if (votes.BUY > votes.SELL && votes.BUY > votes.HOLD) return 'BUY'
    if (votes.SELL > votes.BUY && votes.SELL > votes.HOLD) return 'SELL'
    return 'HOLD'
  }
}

export interface MultiAgentResult {
  ticker: string
  agents: AgentResult[]
  synthesis: string
  consensus: string
  timestamp: string
}

export interface SymbolicResult {
  ticker: string
  rules: { rule: string; signal: string; triggered: boolean; detail: string }[]
  triggeredCount: number
  buySignals: number
  sellSignals: number
  overallSignal: string
  confidence: number
}
