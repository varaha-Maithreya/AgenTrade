import { FundamentalService } from '../fundamentals/fundamental.service'
import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'
import { MemoryService } from './memory.service'
import { RegressionService } from '../quant/regression.service'
import { HMMService } from '../quant/hmm.service'
import { BacktestService } from '../quant/backtest.service'
import { MonteCarloService } from '../quant/montecarlo.service'
import { QuantService } from '../quant/quant.service'
import { GarchService } from '../quant/garch.service'
import { KalmanService } from '../quant/kalman.service'
import { OptionsPricingService } from '../quant/options.service'
import { TimesFMService } from '../quant/timesfm.service'
import { RiskService } from '../risk/risk.service'
import { InsiderService } from '../insider/insider.service'
import { CausalService } from '../causal/causal.service'
import { FredService } from '../ingestion/sources/fred/fred.service'
import { SearchService } from '../search/search.service'
import { WebullService } from '../webull/webull.service'
import { WebullRagService } from '../webull/webull-rag.service'
import { DataSourceManager } from '../data-sources/data-source.manager'
import { KnowledgeService } from '../knowledge/knowledge.service'
import { ScreenerService, VolatilityUniverse } from '../screener/screener.service'
import { FmpService } from '../fmp/fmp.service'
import { PriceService } from '../prices/price.service'
import { OrchestratorService } from '../orchestrator/orchestrator.service'
import axios from 'axios'

/**
 * AI Chat Service — the "God Mode" interface.
 *
 * Users chat in natural language. Gemini Flash receives the message
 * along with a compressed tool schema. It decides which AgenTrade tools to call,
 * executes them, feeds results back to the LLM, and returns a final answer.
 */

interface ToolDefinition {
  name: string
  description: string
  parameters: string
  execute: (params: Record<string, string>) => Promise<any>
}

export interface McpToolManifest {
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<string, { type: string; description: string }>
    required: string[]
  }
}

export interface ChatResponse {
  response: string
  toolsUsed: string[]
  toolsCount: number
  model: string
  usage?: any
  timestamp: string
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name)
  private tools: ToolDefinition[]

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
    private regressionService: RegressionService,
    private hmmService: HMMService,
    private backtestService: BacktestService,
    private monteCarloService: MonteCarloService,
    private quantService: QuantService,
    private garchService: GarchService,
    private kalmanService: KalmanService,
    private optionsService: OptionsPricingService,
    private timesFMService: TimesFMService,
    private riskService: RiskService,
    private insiderService: InsiderService,
    private causalService: CausalService,
    private fredService: FredService,
    private searchService: SearchService,
    private webullService: WebullService,
    private webullRag: WebullRagService,
    private dataSourceManager: DataSourceManager,
    private memory: MemoryService,
    private knowledgeService: KnowledgeService,
    private screenerService: ScreenerService,
    private fmpService: FmpService,
    private priceService: PriceService,
    private fundamentalService: FundamentalService,
    private orchestrator: OrchestratorService,
  ) {
    this.tools = this.buildToolRegistry()
  }

  async getStatus() {
    const preferred = this.gemini.preferredProvider()
    return {
      available: this.gemini.available,
      model: preferred === 'groq' ? 'groq/llama-3.3-70b' : preferred === 'gemini' ? 'gemini-2.0-flash' : 'unavailable',
      preferredProvider: preferred,
      stats: this.gemini.getTokenStats()
    }
  }

  async chat(message: string, history: { role: string; content: string }[] = [], userId = 'anonymous', sessionId?: string): Promise<ChatResponse> {
    if (!this.gemini.available) {
      return this.deterministicFallbackResponse(message)
    }

    const turns: { role: string; content: string }[] = [
      { role: 'system', content: this.buildSystemPrompt() },
      ...history.slice(-10),
      { role: 'user', content: message },
    ]

    const toolsInvoked: string[] = []
    let toolCallCount = 0
    while (toolCallCount < 5) {
      if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, 'Reasoning...')
      const llmResponse = await this.callGemini(turns)
      const toolCall = this.parseToolCall(llmResponse)
      if (!toolCall) {
        if (this.isUnavailableResponse(llmResponse)) {
          return this.deterministicFallbackResponse(message)
        }
        if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, 'Finalizing response...')
        return { 
          response: llmResponse, 
          toolsUsed: toolsInvoked,
          toolsCount: toolCallCount, 
          model: this.gemini.preferredProvider() === 'groq' ? 'groq/llama-3.3-70b' : 'gemini-2.0-flash',
          timestamp: new Date().toISOString() 
        }
      }

      this.logger.log(`Executing tool: ${toolCall.name}`)
      if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, `Calling ${toolCall.name} tool...`)
      toolsInvoked.push(toolCall.name)
      let toolResult: any
      try {
        toolResult = await this.executeTool(toolCall.name, toolCall.params)
      } catch (err: any) {
        this.logger.error(`Tool execution failed: ${toolCall.name} - ${err.message}`)
        toolResult = { error: `Tool execution failed: ${err.message}` }
      }
      
      turns.push({ role: 'assistant', content: llmResponse })
      turns.push({ role: 'user', content: `[TOOL_RESULT:${toolCall.name}]\n${JSON.stringify(toolResult).slice(0, 3000)}` })
      toolCallCount++
    }

    if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, 'Generating final analysis...')
    const finalResponse = await this.callGemini(turns)
    if (this.isUnavailableResponse(finalResponse)) {
      return this.deterministicFallbackResponse(message)
    }
    return { 
      response: finalResponse, 
      toolsUsed: toolsInvoked,
      toolsCount: toolCallCount, 
      model: this.gemini.preferredProvider() === 'groq' ? 'groq/llama-3.3-70b' : 'gemini-2.0-flash',
      timestamp: new Date().toISOString() 
    }
  }

  async tickerChat(message: string, ticker: string, history: { role: string; content: string }[] = [], userId = 'anonymous', sessionId?: string): Promise<ChatResponse> {
    const t = ticker.toUpperCase()
    const systemPrompt = `${this.buildSystemPrompt()}\n\nCONTEXT FOR ${t}: Assume the user is asking about this ticker unless they specify otherwise.`
    
    const turns: { role: string; content: string }[] = [
      { role: 'system', content: systemPrompt },
      ...history.slice(-10),
      { role: 'user', content: message },
    ]

    const toolsInvoked: string[] = []
    let toolCallCount = 0
    while (toolCallCount < 5) {
      if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, `Analyzing ${t}...`)
      const llmResponse = await this.callGemini(turns)
      const toolCall = this.parseToolCall(llmResponse)
      if (!toolCall) {
        if (this.isUnavailableResponse(llmResponse)) {
          return this.deterministicFallbackResponse(message, t)
        }
        if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, `Finalizing ${t} research...`)
        return { 
          response: llmResponse, 
          toolsUsed: toolsInvoked,
          toolsCount: toolCallCount, 
          model: this.gemini.preferredProvider() === 'groq' ? 'groq/llama-3.3-70b' : 'gemini-2.0-flash',
          timestamp: new Date().toISOString() 
        }
      }
      
      this.logger.log(`Executing tool (tickerChat): ${toolCall.name}`)
      if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, `Gathering ${toolCall.name} data for ${t}...`)
      toolsInvoked.push(toolCall.name)
      let toolResult: any
      try {
        toolResult = await this.executeTool(toolCall.name, { ...toolCall.params, ticker: toolCall.params.ticker || t })
      } catch (err: any) {
        this.logger.error(`Tool execution failed (tickerChat): ${toolCall.name} - ${err.message}`)
        toolResult = { error: `Tool execution failed: ${err.message}` }
      }

      turns.push({ role: 'assistant', content: llmResponse })
      turns.push({ role: 'user', content: `[TOOL_RESULT:${toolCall.name}]\n${JSON.stringify(toolResult).slice(0, 3000)}` })
      toolCallCount++
    }

    if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, 'Wrapping up analysis...')
    const finalTickerResponse = await this.callGemini(turns)
    if (this.isUnavailableResponse(finalTickerResponse)) {
      return this.deterministicFallbackResponse(message, t)
    }
    return { 
      response: finalTickerResponse, 
      toolsUsed: toolsInvoked,
      toolsCount: toolCallCount, 
      model: this.gemini.preferredProvider() === 'groq' ? 'groq/llama-3.3-70b' : 'gemini-2.0-flash',
      timestamp: new Date().toISOString() 
    }
  }

  getMcpTools(): McpToolManifest[] {
    return this.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      inputSchema: { 
        type: 'object', 
        properties: this.parseToolParameters(tool.parameters), 
        required: [] 
      }
    }))
  }

  async executeToolDirect(toolName: string, params: Record<string, any>): Promise<any> {
    const tool = this.tools.find(t => t.name === toolName)
    if (!tool) return { error: `Tool ${toolName} not found` }
    return tool.execute(params)
  }

  async quickAnalysis(ticker: string): Promise<string> {
    const data = await this.executeTool('get_intelligence_report', { query: `Comprehensive analysis for ${ticker}`, ticker })
    return this.callGemini([
      { role: 'system', content: 'You are a Senior CI Officer. Synthesize this intelligence report into a BUY/HOLD/SELL verdict.' },
      { role: 'user', content: JSON.stringify(data) }
    ])
  }

  private buildSystemPrompt(): string {
    const toolList = this.tools.map(t => `- ${t.name}: ${t.description} | params: ${t.parameters}`).join('\n')
    return `You are AgenTrade Terminal AI, an expert institutional-grade market researcher.
Your goal is to provide precise, data-driven answers.

When you need data, you MUST use one of the tools below. 
To call a tool, use EXACTLY this format: TOOL_CALL:tool_name|param1=val1|param2=val2
Do not add any conversational text when calling a tool. Just output the TOOL_CALL line.

AVAILABLE TOOLS:
${toolList}`
  }

  private parseToolCall(text: string) {
    // Regex allows for optional spaces after TOOL_CALL: and around the tool name
    const match = text.match(/TOOL_CALL:\s*(\w+)\s*(?:\|(.+))?/)
    if (!match) return null
    
    const toolName = match[1].trim()
    const params: any = {}
    
    if (match[2]) {
      match[2].split('|').forEach(p => {
        const parts = p.split('=')
        if (parts.length >= 2) {
          const k = parts[0].trim()
          // Join the rest in case the value itself contains an '='
          // and strip quotes if the LLM added them
          const v = parts.slice(1).join('=').trim().replace(/^["'](.*)["']$/, '$1')
          if (k && v) params[k] = v
        }
      })
    }
    return { name: toolName, params }
  }

  private async executeTool(name: string, params: any) {
    const tool = this.tools.find(t => t.name === name)
    return tool ? tool.execute(params) : { error: 'Tool not found' }
  }

  private async callGemini(messages: any[]) {
    return this.gemini.chat(messages, { temperature: 0.2 })
  }

  private isUnavailableResponse(text: string) {
    const lower = (text || '').toLowerCase()
    return (
      lower.includes('llm engine is currently unavailable') ||
      lower.includes('llm services are currently unavailable') ||
      lower.includes('please ensure gemini_api_key') ||
      lower.includes('please ensure groq_api_key')
    )
  }

  private extractTickerFromMessage(message: string): string | null {
    const match = message.toUpperCase().match(/\b[A-Z]{1,5}\b/g)
    if (!match?.length) return null
    const skip = new Set(['TOP', 'TODAY', 'SIGNALS', 'RISK', 'MACRO', 'NEWS', 'THE', 'AND', 'WITH'])
    const ticker = match.find((token) => !skip.has(token))
    return ticker || null
  }

  private async deterministicFallbackResponse(message: string, forcedTicker?: string): Promise<ChatResponse> {
    const now = new Date().toISOString()
    const msg = (message || '').toLowerCase()

    if (msg.includes('top signals') || msg.includes('signals today')) {
      const signals = await this.prisma.signal.findMany({
        where: {
          generatedAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
          },
        },
        orderBy: [
          { score: 'desc' },
          { generatedAt: 'desc' },
        ],
        take: 8,
      })

      const lines = signals.map((s, idx) => {
        const ts = new Date(s.generatedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
        return `${idx + 1}. ${s.ticker} | ${s.label} | score ${s.score.toFixed(1)} | ${ts}`
      })

      const response = lines.length
        ? `Top signals in the last 24h:\n${lines.join('\n')}\n\nLLM is rate-limited right now, so this is a deterministic feed response.`
        : 'No signals generated in the last 24h. Ingestion may still be warming up.'

      return {
        response,
        toolsUsed: ['deterministic_signal_feed'],
        toolsCount: 1,
        model: 'deterministic-fallback',
        timestamp: now,
      }
    }

    const requestedTicker = (forcedTicker || this.extractTickerFromMessage(message) || '').toUpperCase()
    if (requestedTicker) {
      const [quote, score] = await Promise.all([
        this.prisma.stockQuote.findFirst({
          where: { ticker: requestedTicker },
          orderBy: { fetchedAt: 'desc' },
        }),
        this.prisma.multiFactorScore.findFirst({
          where: { ticker: requestedTicker },
          orderBy: { computedAt: 'desc' },
        }),
      ])

      if (quote || score) {
        const response = [
          `${requestedTicker} snapshot (deterministic fallback):`,
          quote ? `Price: ${quote.price.toFixed(2)} (${quote.changePct.toFixed(2)}%)` : 'Price: unavailable',
          score ? `Multi-factor: ${score.finalScore.toFixed(1)} (${score.finalLabel})` : 'Multi-factor: unavailable',
          'LLM is temporarily rate-limited; retry in a minute for full AI reasoning.',
        ].join('\n')

        return {
          response,
          toolsUsed: ['deterministic_ticker_snapshot'],
          toolsCount: 1,
          model: 'deterministic-fallback',
          timestamp: now,
        }
      }
    }

    return {
      response: 'LLM providers are temporarily rate-limited. You can still ask for Top signals today? or Analyze <TICKER> and I will return deterministic results from live database data.',
      toolsUsed: [],
      toolsCount: 0,
      model: 'deterministic-fallback',
      timestamp: now,
    }
  }

  private buildToolRegistry(): ToolDefinition[] {
    return [
      {
        name: 'search_articles',
        description: 'Semantic & keyword search across internal database.',
        parameters: 'query (req), ticker (opt)',
        execute: async (p) => this.searchService.searchArticles(p.query, 10, p.ticker)
      },
      {
        name: 'get_intelligence_report',
        description: 'Full RAG report synthesizing internal and web data.',
        parameters: 'query (req), ticker (opt)',
        execute: async (p) => this.searchService.query(p.query, p.ticker)
      },
      {
        name: 'fetch_ticker_news',
        description: 'Fetch live news articles for a specific ticker using yfinance with DistilRoBERTa sentiment scoring applied to each article. Returns titles, links, publisher, published date, summary, and per-article sentiment (positive/negative/neutral). Also returns an overall sentiment_summary with bullish/bearish counts and avg score.',
        parameters: 'ticker (req), limit (opt, default 10)',
        execute: async (p) => {
          const nlpUrl = process.env.NLP_SERVICE_URL || 'http://nlp:8000'
          const ticker = (p.ticker || '').toUpperCase()
          if (!ticker) throw new Error('ticker is required')
          const limit = this.parseIntParam(p.limit, 10)
          const resp = await axios.get(`${nlpUrl}/ticker-news`, { params: { ticker, limit }, timeout: 30000 })
          return resp.data
        }
      },
      {
        name: 'analyze_news_sentiment',
        description: 'Run DistilRoBERTa financial sentiment analysis on a text snippet (headline or article body). Returns label (positive/negative/neutral), score (-1 to +1), and confidence.',
        parameters: 'text (req)',
        execute: async (p) => {
          const nlpUrl = process.env.NLP_SERVICE_URL || 'http://nlp:8000'
          const text = (p.text || '').slice(0, 1000)
          if (!text) throw new Error('text is required')
          const resp = await axios.post(`${nlpUrl}/analyze`, {
            article_id: 'on-demand',
            title: text,
            summary: '',
          }, { timeout: 15000 })
          return {
            label: resp.data.sentiment_label,
            score: resp.data.sentiment_score,
            confidence: resp.data.sentiment_confidence,
          }
        }
      },
      {
        name: 'web_search',
        description: 'Live web search for latest news/data.',
        parameters: 'query (req)',
        execute: async (p) => this.searchService.webSearch(p.query, 5)
      },
      {
        name: 'get_price',
        description: 'Get latest stock quote.',
        parameters: 'ticker (req)',
        execute: async (p) => {
          const t = p.ticker?.toUpperCase() || ''
          await this.priceService.ensurePriceData(t)
          return this.prisma.stockQuote.findFirst({ where: { ticker: t }, orderBy: { fetchedAt: 'desc' } })
        }
      },
      {
        name: 'get_garch_volatility',
        description: 'Advanced volatility clustering model.',
        parameters: 'ticker (req)',
        execute: async (p) => {
          const t = p.ticker?.toUpperCase() || ''
          await this.priceService.ensurePriceData(t)
          return this.garchService.analyze(t)
        }
      },
      {
        name: 'get_kalman_trend',
        description: 'Adaptive Bayesian trend filter.',
        parameters: 'ticker (req)',
        execute: async (p) => {
          const t = p.ticker?.toUpperCase() || ''
          await this.priceService.ensurePriceData(t)
          return this.kalmanService.analyze(t)
        }
      },
      {
        name: 'get_regression_forecast',
        description: 'OLS-based price regression forecast with confidence intervals.',
        parameters: 'ticker (req), lookback_days (opt), forecast_days (opt)',
        execute: async (p) => {
          const t = (p.ticker || '').toUpperCase()
          await this.priceService.ensurePriceData(t)
          return this.regressionService.forecast(
            t,
            this.parseIntParam(p.lookback_days || p.lookbackDays, 90),
            this.parseIntParam(p.forecast_days || p.forecastDays, 30),
          )
        }
      },
      {
        name: 'get_monte_carlo_stock',
        description: 'Monte Carlo stock simulation with confidence bands and end-price percentiles. Optionally apply news-driven sentiment bias and event volatility multiplier to the GBM model.',
        parameters: 'ticker (req), days (opt), num_simulations (opt), current_price (opt), sentiment_bias (opt, -0.05 to 0.05 daily drift adj), event_vol_multiplier (opt, 1.0=no change, 1.5=earnings, 2.0=high uncertainty)',
        execute: async (p) => {
          const t = (p.ticker || '').toUpperCase()
          await this.priceService.ensurePriceData(t)
          return this.monteCarloService.runSingleStockSimulation({
            ticker: t,
            days: this.parseIntParam(p.days, 30),
            numSimulations: this.parseIntParam(p.num_simulations || p.numSimulations, 4000),
            currentPrice: p.current_price || p.currentPrice ? this.parseFloatParam(p.current_price || p.currentPrice, 0) : undefined,
            sentimentBias: p.sentiment_bias != null ? this.parseFloatParam(p.sentiment_bias, 0) : undefined,
            eventVolMultiplier: p.event_vol_multiplier != null ? this.parseFloatParam(p.event_vol_multiplier, 1.0) : undefined,
          })
        }
      },
      {
        name: 'get_hmm_regime',
        description: 'Hidden Markov Model market regime detection (bull/bear/neutral).',
        parameters: 'ticker (req), lookback_days (opt), num_states (opt)',
        execute: async (p) => {
          const t = (p.ticker || '').toUpperCase()
          await this.priceService.ensurePriceData(t)
          return this.hmmService.analyze(
            t,
            this.parseIntParam(p.lookback_days || p.lookbackDays, 252),
            this.parseIntParam(p.num_states || p.numStates, 2),
          )
        }
      },
      {
        name: 'get_timesfm_forecast',
        description: 'TimesFM foundation-model forecast for the specified ticker.',
        parameters: 'ticker (req), horizon (opt)',
        execute: async (p) => {
          const t = (p.ticker || '').toUpperCase()
          await this.priceService.ensurePriceData(t)
          return this.timesFMService.forecast(t, this.parseIntParam(p.horizon, 32))
        }
      },
      {
        name: 'get_quant_portfolio_risk',
        description: 'Quant portfolio risk metrics (Sharpe, Sortino, VaR, drawdown, volatility).',
        parameters: '',
        execute: async () => this.quantService.getPortfolioRisk()
      },
      {
        name: 'get_quant_correlation_matrix',
        description: 'Correlation matrix for a list of tickers using recent returns.',
        parameters: 'tickers_csv (req)',
        execute: async (p) => {
          const tickers = (p.tickers_csv || p.tickers || '')
            .split(',')
            .map((s: string) => s.trim().toUpperCase())
            .filter(Boolean)
          await Promise.all(tickers.map((t: string) => this.priceService.ensurePriceData(t)))
          return this.quantService.getCorrelationMatrix(tickers)
        }
      },
      {
        name: 'compare_relative_value',
        description: 'Compare relative value and composite factors between two tickers.',
        parameters: 'ticker1 (req), ticker2 (req)',
        execute: async (p) => {
          const t1 = (p.ticker1 || '').toUpperCase()
          const t2 = (p.ticker2 || '').toUpperCase()
          await Promise.all([this.priceService.ensurePriceData(t1), this.priceService.ensurePriceData(t2)])
          return this.quantService.compareRelativeValue(t1, t2)
        }
      },
      {
        name: 'price_option_black_scholes',
        description: 'Price option and Greeks using Black-Scholes model.',
        parameters: 'spot (req), strike (req), time_to_expiry (req), risk_free_rate (opt), volatility (req), option_type (opt)',
        execute: async (p) => this.optionsService.blackScholes({
          spot: this.parseFloatParam(p.spot, 0),
          strike: this.parseFloatParam(p.strike, 0),
          timeToExpiry: this.parseFloatParam(p.time_to_expiry || p.timeToExpiry, 30 / 365),
          riskFreeRate: this.parseFloatParam(p.risk_free_rate || p.riskFreeRate, 0.045),
          volatility: this.parseFloatParam(p.volatility, 0.2),
          optionType: this.parseOptionType(p.option_type || p.optionType),
        })
      },
      {
        name: 'get_option_implied_volatility',
        description: 'Estimate implied volatility from market option price.',
        parameters: 'spot (req), strike (req), time_to_expiry (req), risk_free_rate (opt), market_price (req), option_type (opt)',
        execute: async (p) => this.optionsService.impliedVolatility({
          spot: this.parseFloatParam(p.spot, 0),
          strike: this.parseFloatParam(p.strike, 0),
          timeToExpiry: this.parseFloatParam(p.time_to_expiry || p.timeToExpiry, 30 / 365),
          riskFreeRate: this.parseFloatParam(p.risk_free_rate || p.riskFreeRate, 0.045),
          marketPrice: this.parseFloatParam(p.market_price || p.marketPrice, 0),
          optionType: this.parseOptionType(p.option_type || p.optionType),
        })
      },
      {
        name: 'build_option_chain',
        description: 'Build a theoretical multi-expiry option chain with Greeks.',
        parameters: 'spot (req), volatility (req), days_to_expiry_csv (req), strikes_csv (req), risk_free_rate (opt)',
        execute: async (p) => this.optionsService.buildOptionChain({
          spot: this.parseFloatParam(p.spot, 0),
          volatility: this.parseFloatParam(p.volatility, 0.25),
          daysToExpiry: this.parseNumberListParam(p.days_to_expiry_csv || p.daysToExpiryCsv),
          strikes: this.parseNumberListParam(p.strikes_csv || p.strikesCsv),
          riskFreeRate: this.parseFloatParam(p.risk_free_rate || p.riskFreeRate, 0.045),
        })
      },
      {
        name: 'get_risk_dashboard',
        description: 'Comprehensive portfolio risk dashboard and recommendations.',
        parameters: '',
        execute: async () => this.riskService.getRiskDashboard()
      },
      {
        name: 'get_fred_latest_indicators',
        description: 'Latest cached FRED macroeconomic indicators.',
        parameters: '',
        execute: async () => this.fredService.getLatestIndicators()
      },
      {
        name: 'get_fred_series_history',
        description: 'Historical cached values for a specific FRED series.',
        parameters: 'series_id (req), limit (opt)',
        execute: async (p) => this.fredService.getSeriesHistory(
          (p.series_id || p.seriesId || '').toUpperCase(),
          this.parseIntParam(p.limit, 50),
        )
      },
      {
        name: 'get_fundamentals',
        description: 'Get P/E, EPS, Growth metrics.',
        parameters: 'ticker (req)',
        execute: async (p) => this.prisma.fundamentalData.findUnique({ where: { ticker: p.ticker?.toUpperCase() } })
      },
      {
        name: 'get_insider_activity',
        description: 'Get insider transaction history.',
        parameters: 'ticker (req)',
        execute: async (p) => this.insiderService.getInsiderActivity(p.ticker?.toUpperCase() || '')
      },
      {
        name: 'get_data_source_status',
        description: 'Get live status of all configured market/account data providers.',
        parameters: '',
        execute: async () => this.dataSourceManager.getStatus()
      },
      {
        name: 'search_webull_docs',
        description: 'Search local Webull OpenAPI/MCP docs corpus (llms.txt, about, trade overview, mcp).',
        parameters: 'query (req)',
        execute: async (p) => this.webullRag.search(p.query || '')
      },
      {
        name: 'get_webull_accounts',
        description: 'List connected Webull brokerage accounts.',
        parameters: '',
        execute: async () => this.webullService.getAccounts()
      },
      {
        name: 'get_webull_portfolio',
        description: 'Get full Webull portfolio summary with balances and positions.',
        parameters: '',
        execute: async () => this.webullService.getPortfolioSummary()
      },
      {
        name: 'get_webull_positions',
        description: 'Get Webull positions for one account.',
        parameters: 'accountId (req)',
        execute: async (p) => this.webullService.getPositions(p.accountId || p.account_id || '')
      },
      {
        name: 'get_webull_snapshot',
        description: 'Get real-time Webull stock snapshot for one or many symbols.',
        parameters: 'symbols_csv (req)',
        execute: async (p) => {
          const symbols = (p.symbols_csv || p.symbols || '')
            .split(',')
            .map((s: string) => s.trim().toUpperCase())
            .filter(Boolean)
          return this.webullService.getStockSnapshot(symbols)
        }
      },
      {
        name: 'python_execute',
        description: 'Execute a custom Python trading algorithm with numpy/pandas/scipy/sklearn/matplotlib. Returns stdout, stderr, and base64-encoded plots.',
        parameters: 'code (req), ticker (opt)',
        execute: async (p) => {
          const nlpUrl = process.env.NLP_SERVICE_URL || 'http://localhost:8000'
          const resp = await axios.post(`${nlpUrl}/execute`, {
            code: p.code,
            context: { ticker: p.ticker?.toUpperCase() || '' }
          }, { timeout: 35000 })
          return resp.data
        }
      },
      {
        name: 'get_macro_geo_nodes',
        description: 'Fetch all recently geocoded macro events (lat, lon, title, severity) for the 3D globe.',
        parameters: 'hours (opt)',
        execute: async (p) => this.causalService.getGeospatialNodes(p.hours ? parseInt(p.hours) : 24)
      },
      {
        name: 'get_causal_graph',
        description: 'Fetch Neo4j causal network (nodes and links) for a specific event title.',
        parameters: 'title (req)',
        execute: async (p) => this.causalService.getGraphDataForEvent(p.title)
      },
      {
        name: 'run_causal_analysis',
        description: 'Run deep LLM-based causal impact analysis for a specific event.',
        parameters: 'title (req), eventType (opt), severity (opt)',
        execute: async (p) => this.causalService.analyzeMacroEvent({
          title: p.title,
          eventType: p.eventType || 'unknown',
          severity: p.severity || 'medium'
        })
      },
      {
        name: 'knowledge_context',
        description: 'Get all cached knowledge about a ticker from the Neo4j graph: prices, news, analyses, signals, fundamentals, and peer relationships.',
        parameters: 'ticker (req)',
        execute: async (p) => this.knowledgeService.getTickerContext(p.ticker?.toUpperCase() || '')
      },
      {
        name: 'knowledge_search',
        description: 'Search the knowledge graph for tickers, news, or analyses matching a text query.',
        parameters: 'query (req)',
        execute: async (p) => this.knowledgeService.searchKnowledge(p.query || '')
      },
      {
        name: 'get_backtest_results',
        description: 'Get stored quant backtest runs for a ticker or strategy.',
        parameters: 'ticker (opt), strategy (opt), limit (opt)',
        execute: async (p) => this.backtestService.getBacktestResults({
          ticker: p.ticker ? p.ticker.toUpperCase() : undefined,
          strategy: p.strategy,
          limit: this.parseIntParam(p.limit, 10),
        })
      },
      {
        name: 'get_highest_volatility_stocks',
        description: 'Single-call high-volatility screener using existing market mover logic (absolute session % move).',
        parameters: 'limit (opt), universe (opt: combined|most-active|gainers-losers)',
        execute: async (p) => {
          const rawUniverse = String(p.universe || 'combined')
          const universe: VolatilityUniverse =
            rawUniverse === 'most-active' || rawUniverse === 'gainers-losers' || rawUniverse === 'combined'
              ? rawUniverse
              : 'combined'
          return this.screenerService.getHighestVolatility(this.parseIntParam(p.limit, 10), universe)
        }
      },
      // ── FMP Financial Statements ──────────────────────────────────────────
      {
        name: 'get_income_statement',
        description: 'Get income statement (revenue, gross profit, EBITDA, net income, EPS). Essential for fundamental trading decisions.',
        parameters: 'ticker (req), period (opt: annual|quarter), limit (opt)',
        execute: async (p) => this.fmpService.getIncomeStatement(
          (p.ticker || '').toUpperCase(),
          (p.period === 'quarter' ? 'quarter' : 'annual'),
          this.parseIntParam(p.limit, 5),
        )
      },
      {
        name: 'get_balance_sheet',
        description: 'Get balance sheet (assets, liabilities, debt, equity, cash). Use to assess financial health and leverage.',
        parameters: 'ticker (req), period (opt: annual|quarter), limit (opt)',
        execute: async (p) => this.fmpService.getBalanceSheet(
          (p.ticker || '').toUpperCase(),
          (p.period === 'quarter' ? 'quarter' : 'annual'),
          this.parseIntParam(p.limit, 5),
        )
      },
      {
        name: 'get_cash_flow',
        description: 'Get cash flow statement (operating, investing, financing cash flows, free cash flow). Critical for valuation.',
        parameters: 'ticker (req), period (opt: annual|quarter), limit (opt)',
        execute: async (p) => this.fmpService.getCashFlowStatement(
          (p.ticker || '').toUpperCase(),
          (p.period === 'quarter' ? 'quarter' : 'annual'),
          this.parseIntParam(p.limit, 5),
        )
      },
      // ── FMP Technical Indicators ──────────────────────────────────────────
      {
        name: 'get_technical_indicator',
        description: 'Get technical indicator values from FMP (rsi, sma, ema, macd, bollinger, wma, dema, tema, williams, adx). Use for entry/exit timing.',
        parameters: 'ticker (req), type (req: rsi|sma|ema|macd|bollinger|adx), period (opt)',
        execute: async (p) => this.fmpService.getTechnicalIndicators(
          (p.ticker || '').toUpperCase(),
          (p.type || 'rsi').toLowerCase(),
          this.parseIntParam(p.period, 14),
        )
      },
      // ── FMP Valuation ─────────────────────────────────────────────────────
      {
        name: 'get_dcf_valuation',
        description: 'Get DCF (discounted cash flow) intrinsic value estimate from FMP. Compare to current price to find over/undervalued stocks.',
        parameters: 'ticker (req)',
        execute: async (p) => this.fmpService.getDcfValuation((p.ticker || '').toUpperCase())
      },
      {
        name: 'get_analyst_price_targets',
        description: 'Get analyst price target history. Shows consensus PT, upside/downside vs current price.',
        parameters: 'ticker (req)',
        execute: async (p) => this.fmpService.getAnalystPriceTargets((p.ticker || '').toUpperCase())
      },
      // ── FMP Dividends & Earnings ──────────────────────────────────────────
      {
        name: 'get_dividend_history',
        description: 'Get historical dividend payments. Use to assess dividend yield, growth rate, and payout consistency.',
        parameters: 'ticker (req)',
        execute: async (p) => this.fmpService.getDividendHistory((p.ticker || '').toUpperCase())
      },
      {
        name: 'get_earnings_history',
        description: 'Get historical EPS actuals vs estimates with surprise %. Use to assess earnings consistency and beat rate.',
        parameters: 'ticker (req), limit (opt)',
        execute: async (p) => this.fmpService.getHistoricalEarnings(
          (p.ticker || '').toUpperCase(),
          this.parseIntParam(p.limit, 10),
        )
      },
      // ── FMP SEC & Ownership ───────────────────────────────────────────────
      {
        name: 'get_sec_filings',
        description: 'Get recent SEC filings (10-K, 10-Q, 8-K, DEF 14A). Use to find material events and regulatory disclosures.',
        parameters: 'ticker (req), limit (opt)',
        execute: async (p) => this.fmpService.getSecFilings(
          (p.ticker || '').toUpperCase(),
          this.parseIntParam(p.limit, 10),
        )
      },
      {
        name: 'get_institutional_ownership',
        description: 'Get institutional holders (funds, ETFs, institutions) and their position sizes. Use to assess smart money flow.',
        parameters: 'ticker (req)',
        execute: async (p) => this.fmpService.getInstitutionalOwnership((p.ticker || '').toUpperCase())
      },
      {
        name: 'run_swarm_analysis',
        description: 'Run parallel multi-agent swarm analysis (analyst, risk, macro, contrarian) for a specific ticker. Returns a comprehensive report with consensus recommendation.',
        parameters: 'ticker (req)',
        execute: async (p) => this.orchestrator.multiAgentAnalysis((p.ticker || '').toUpperCase())
      },
    ]
  }

  private parseToolParameters(params: string) {
    const res: any = {}
    params.split(',').forEach(p => {
      const name = p.trim().split(' ')[0]
      if (name) res[name] = { type: 'string', description: p.trim() }
    })
    return res
  }

  private parseIntParam(value: unknown, defaultValue: number): number {
    const parsed = Number.parseInt(String(value ?? ''), 10)
    return Number.isFinite(parsed) ? parsed : defaultValue
  }

  private parseFloatParam(value: unknown, defaultValue: number): number {
    const parsed = Number.parseFloat(String(value ?? ''))
    return Number.isFinite(parsed) ? parsed : defaultValue
  }

  private parseNumberListParam(value: unknown): number[] {
    const raw = String(value ?? '')
    return raw
      .split(',')
      .map(item => Number.parseFloat(item.trim()))
      .filter(item => Number.isFinite(item))
  }

  private parseOptionType(value: unknown): 'call' | 'put' {
    const optionType = String(value ?? 'call').toLowerCase()
    return optionType === 'put' ? 'put' : 'call'
  }
}


