import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'
import { RegressionService } from '../quant/regression.service'
import { HMMService } from '../quant/hmm.service'
import { RegimeSwitchingService } from '../quant/regime-switching.service'
import { FUNDAMENTALS_ANALYST_SYSTEM_PROMPT } from '../llm/prompts/fundamentals-analyst'
import { MARKET_ANALYST_SYSTEM_PROMPT } from '../llm/prompts/market-analyst'
import { NEWS_ANALYST_SYSTEM_PROMPT } from '../llm/prompts/news-analyst'
import { SENTIMENT_ANALYST_SYSTEM_PROMPT } from '../llm/prompts/sentiment-analyst'

const AGENT_OUTPUT_CONTRACT = `

Respond in at most 250 words. No tools are available: every piece of data you have is in this prompt, so do not ask for more.
End your reply with exactly one line in this form, choosing one option:
FINAL TRANSACTION PROPOSAL: **BUY** | **HOLD** | **SELL**`

/**
 * Fill the template placeholders used by the ported analyst prompts.
 * The orchestrator runs agents without tool access, so tool references are
 * neutralised and all market data is injected as inline context.
 */
function renderAgentPrompt(template: string, ticker: string, dataContext: string): string {
  const now = new Date()
  const weekAgo = new Date(now.getTime() - 7 * 86400000)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const values: Record<string, string> = {
    tool_names: 'none (all available data is provided inline below)',
    current_date: iso(now),
    start_date: iso(weekAgo),
    end_date: iso(now),
    ticker,
    instrument_context: `\n\n${dataContext}`,
    news_block: '(no headlines supplied; rely on the recent signals in the context above)',
    stocktwits_block: '(not available)',
    reddit_block: '(not available)',
  }
  const filled = template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match)
  return `${filled}${AGENT_OUTPUT_CONTRACT}`
}

/** Extract BUY/HOLD/SELL, preferring the explicit proposal line over free-text mentions. */
export function parseRecommendation(text: string): string {
  if (!text) return 'N/A'
  const proposals = [...text.matchAll(/FINAL TRANSACTION PROPOSAL:\s*\**\s*(BUY|HOLD|SELL)\b/gi)]
  if (proposals.length > 0) return proposals[proposals.length - 1][1].toUpperCase()
  const verdict = text.match(/\b(?:verdict|recommendation)\s*[:\-]\s*\**\s*(BUY|HOLD|SELL)\b/i)
  if (verdict) return verdict[1].toUpperCase()
  const upper = text.toUpperCase()
  const counts = (['BUY', 'SELL', 'HOLD'] as const).map(
    k => [k, (upper.match(new RegExp(`\\b${k}\\b`, 'g')) || []).length] as const,
  )
  const bestCount = Math.max(...counts.map(c => c[1]))
  const leaders = counts.filter(c => c[1] === bestCount)
  return bestCount === 0 || leaders.length > 1 ? 'HOLD' : leaders[0][0]
}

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
    const dataContext = `
Instrument: ${ticker}
Technical: RSI=${data.technical?.rsi14}, MACD=${data.technical?.macdLine}/${data.technical?.macdSignal}, SMA20=${data.technical?.sma20}, SMA50=${data.technical?.sma50}, BB=${data.technical?.bollingerLower}-${data.technical?.bollingerUpper}, VolumeRatio=${data.technical?.volumeRatio}
Fundamental: P/E=${data.fundamental?.peRatio}, RevGrowth=${data.fundamental?.revenueGrowth}, Margin=${data.fundamental?.profitMargin}
Multi-Factor Score: ${data.multifactor?.finalScore} (${data.multifactor?.label})
Quant Insights: OLS Trend=${data.regression?.predictedTrend}, HMM State=${data.hmm?.currentState}, Regime=${data.regime?.currentRegime}
Price: ${data.quote?.price}, Change: ${data.quote?.changePercent}%
Recent signals: ${data.signals?.map((s: any) => `${s.label}(${s.score})`).join(', ') || 'none'}
Event types detected: ${[...new Set((data.signals ?? []).map((s: any) => s.eventType).filter(Boolean))].join(', ') || 'none'}
`
    const render = (template: string) => renderAgentPrompt(template, ticker, dataContext)

    const prompts: Record<string, string> = {
      analyst: render(FUNDAMENTALS_ANALYST_SYSTEM_PROMPT),
      market: render(MARKET_ANALYST_SYSTEM_PROMPT),
      macro: render(NEWS_ANALYST_SYSTEM_PROMPT),
      news: render(NEWS_ANALYST_SYSTEM_PROMPT),
      sentiment: render(SENTIMENT_ANALYST_SYSTEM_PROMPT),
      risk: `You are a risk manager. For ${ticker}, assess:
1. Position sizing risk (what % of portfolio max?)
2. Stop loss placement
3. Downside scenario
Give specific numbers.
${dataContext}${AGENT_OUTPUT_CONTRACT}`,
      contrarian: `You are a contrarian analyst. Challenge the consensus on ${ticker}.
What could go wrong if the consensus is BUY? What could go right if it's SELL?
Be the devil's advocate.
${dataContext}${AGENT_OUTPUT_CONTRACT}`,
    }

    const prompt = prompts[role]
    if (!prompt) {
      return { agent: role, analysis: `Unknown agent role: ${role}`, confidence: 0, recommendation: 'N/A' }
    }

    try {
      const text = await this.gemini.generate(prompt, { temperature: 0.4, maxTokens: 900 })
      return { agent: role, analysis: text, confidence: 0.7, recommendation: parseRecommendation(text) }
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
