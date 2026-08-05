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

interface ToolDefinition {
  name: string
  description: string
  parameters: string
  execute: (params: Record<string, any>) => Promise<any>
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
      model: preferred === 'groq' ? 'groq/llama-3.3-70b' : preferred === 'gemini' ? 'gemma-4-31b-it' : 'unavailable',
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
    const toolManifest = this.getNativeTools()

    while (toolCallCount < 10) {
      if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, `AI is thinking (Turn ${toolCallCount + 1})...`)
      
      const llmRes = await this.gemini.chatStructured(turns, {
        temperature: 0.1,
        tools: toolManifest
      })

      if (llmRes.thought && sessionId) {
        await (this as any).memory?.setActivity(userId, sessionId, llmRes.thought.slice(0, 100) + '...')
      }

      if (llmRes.functionCalls && llmRes.functionCalls.length > 0) {
        turns.push({ 
          role: 'assistant', 
          content: llmRes.text || 'Executing tools...',
          functionCalls: llmRes.functionCalls
        } as any)
        
        let addedAnyResult = false
        for (const call of llmRes.functionCalls) {
          const toolSignature = `${call.name}:${JSON.stringify(call.args)}`
          
          if (toolsInvoked.includes(toolSignature) && toolCallCount > 3) {
            this.logger.warn(`Blocking repeat tool call: ${toolSignature}`)
            turns.push({ 
              role: 'tool', 
              content: JSON.stringify({ error: 'You already called this tool with these params. Proceed with analysis.' }),
              name: call.name,
              id: call.id 
            } as any)
            addedAnyResult = true
            continue
          }

          this.logger.log(`Executing native tool: ${call.name}`)
          if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, `Executing ${call.name}...`)
          
          toolsInvoked.push(toolSignature)
          let toolResult: any
          try {
            toolResult = await this.executeTool(call.name, call.args)
          } catch (err: any) {
            this.logger.error(`Tool ${call.name} failed: ${err.message}`)
            toolResult = { 
              error: `Service ${call.name} is currently unavailable: ${err.message}.`,
              suggestion: 'Try a different tool or continue with available data.'
            }
          }

          turns.push({ 
            role: 'tool', 
            content: JSON.stringify(toolResult).slice(0, 4000),
            name: call.name,
            id: call.id 
          } as any)
          addedAnyResult = true
        }
        
        if (addedAnyResult) {
          toolCallCount++
          continue
        }
      }

      const toolCall = this.parseToolCall(llmRes.text)
      if (toolCall) {
        const toolSignature = `${toolCall.name}:${JSON.stringify(toolCall.params)}`
        if (toolsInvoked.includes(toolSignature) && toolCallCount > 3) {
           turns.push({ role: 'user', content: "Loop detected. Synthesize now." })
           toolCallCount++
           continue
        }

        this.logger.log(`Executing text-trigger tool: ${toolCall.name}`)
        toolsInvoked.push(toolSignature)
        const toolResult = await this.executeTool(toolCall.name, toolCall.params)
        
        turns.push({ role: 'assistant', content: llmRes.text })
        turns.push({ role: 'user', content: `<tool_result name="${toolCall.name}">${JSON.stringify(toolResult).slice(0, 4000)}</tool_result>` })
        toolCallCount++
        continue
      }

      if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, 'Finalizing response...')
      return { 
        response: llmRes.text, 
        toolsUsed: Array.from(new Set(toolsInvoked.map(s => s.split(':')[0]))),
        toolsCount: toolCallCount, 
        model: 'gemma-4-31b-it',
        timestamp: new Date().toISOString() 
      }
    }

    const finalRes = await this.gemini.chat(turns)
    return { 
      response: finalRes, 
      toolsUsed: Array.from(new Set(toolsInvoked.map(s => s.split(':')[0]))),
      toolsCount: toolCallCount, 
      model: 'gemma-4-31b-it',
      timestamp: new Date().toISOString() 
    }
  }

  async tickerChat(message: string, ticker: string, history: { role: string; content: string }[] = [], userId = 'anonymous', sessionId?: string): Promise<ChatResponse> {
    const t = ticker.toUpperCase()
    const systemPrompt = `${this.buildSystemPrompt()}\n\nCONTEXT: Assume the user is asking about ${t}.`
    
    const turns: { role: string; content: string }[] = [
      { role: 'system', content: systemPrompt },
      ...history.slice(-10),
      { role: 'user', content: message },
    ]

    const toolsInvoked: string[] = []
    let toolCallCount = 0
    const toolManifest = this.getNativeTools()

    while (toolCallCount < 10) {
      if (sessionId) await (this as any).memory?.setActivity(userId, sessionId, `Analyzing ${t}...`)
      
      const llmRes = await this.gemini.chatStructured(turns, {
        temperature: 0.1,
        tools: toolManifest
      })

      if (llmRes.functionCalls && llmRes.functionCalls.length > 0) {
        turns.push({ role: 'assistant', content: llmRes.text })
        for (const call of llmRes.functionCalls) {
          const params = { ...call.args, ticker: call.args.ticker || t }
          const toolSignature = `${call.name}:${JSON.stringify(params)}`
          
          this.logger.log(`Executing native tool (ticker): ${call.name}`)
          toolsInvoked.push(toolSignature)
          const toolResult = await this.executeTool(call.name, params)
          
          turns.push({ 
            role: 'tool', 
            content: JSON.stringify(toolResult).slice(0, 4000),
            name: call.name,
            id: call.id 
          } as any)
        }
        toolCallCount++
        continue
      }

      const toolCall = this.parseToolCall(llmRes.text)
      if (toolCall) {
        const params = { ...toolCall.params, ticker: toolCall.params.ticker || t }
        const toolSignature = `${toolCall.name}:${JSON.stringify(params)}`
        
        this.logger.log(`Executing text tool (ticker): ${toolCall.name}`)
        toolsInvoked.push(toolSignature)
        const toolResult = await this.executeTool(toolCall.name, params)
        
        turns.push({ role: 'assistant', content: llmRes.text })
        turns.push({ role: 'user', content: `<tool_result name="${toolCall.name}">${JSON.stringify(toolResult).slice(0, 4000)}</tool_result>` })
        toolCallCount++
        continue
      }

      return { 
        response: llmRes.text, 
        toolsUsed: Array.from(new Set(toolsInvoked.map(s => s.split(':')[0]))),
        toolsCount: toolCallCount, 
        model: 'gemma-4-31b-it',
        timestamp: new Date().toISOString() 
      }
    }

    const finalTickerRes = await this.gemini.chat(turns)
    return { 
      response: finalTickerRes, 
      toolsUsed: Array.from(new Set(toolsInvoked.map(s => s.split(':')[0]))),
      toolsCount: toolCallCount, 
      model: 'gemma-4-31b-it',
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
    return `You are AgenTrade Terminal AI, an institutional market researcher.
Your goal is to provide precise, data-driven analysis using the tools provided.

When you need data, call the appropriate tool. 
Synthesize all results into a professional report. Use <final_answer> tags for your final summary.`
  }

  private getNativeTools() {
    return this.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: {
        type: 'object',
        properties: this.parseToolParameters(tool.parameters),
        required: []
      }
    }))
  }

  private parseToolCall(text: string) {
    const xmlMatch = text.match(/<tool_call\s+name=["'](\w+)["']\s*(.*?)\/?>/)
    if (xmlMatch) {
      const name = xmlMatch[1]
      const paramsString = xmlMatch[2]
      const params: any = {}
      const attrMatch = paramsString.matchAll(/(\w+)=["'](.*?)["']/g)
      for (const m of attrMatch) {
        params[m[1]] = m[2]
      }
      return { name, params }
    }

    const pipeMatch = text.match(/TOOL_CALL:\s*(\w+)\s*(?:\|(.+))?/)
    if (pipeMatch) {
      const toolName = pipeMatch[1].trim()
      const params: any = {}
      if (pipeMatch[2]) {
        pipeMatch[2].split('|').forEach(p => {
          const parts = p.split('=')
          if (parts.length >= 2) {
            const k = parts[0].trim()
            const v = parts.slice(1).join('=').trim().replace(/^["'](.*)["']$/, '$1')
            if (k && v) params[k] = v
          }
        })
      }
      return { name: toolName, params }
    }
    return null
  }

  private async executeTool(name: string, params: any) {
    const tool = this.tools.find(t => t.name === name)
    return tool ? tool.execute(params) : { error: 'Tool not found' }
  }

  private async callGemini(messages: any[]) {
    return this.gemini.chat(messages, { temperature: 0.1 })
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
        name: 'place_webull_order',
        description: 'Place a trade order on Webull (supports Limit, Market, OTOCO, trailing stops).',
        parameters: 'account_id (req), symbol (req), action (req), order_type (req), quantity (req), price, time_in_force, aux_price',
        execute: async (p) => this.webullService.placeOrder(p.account_id || p.accountId, p)
      },
      {
        name: 'cancel_webull_order',
        description: 'Cancel an open order on Webull.',
        parameters: 'account_id (req), order_id (req)',
        execute: async (p) => this.webullService.cancelOrder(p.account_id || p.accountId, p.order_id || p.orderId)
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
      {
        name: 'get_income_statement',
        description: 'Get income statement (revenue, gross profit, EBITDA, net income, EPS).',
        parameters: 'ticker (req), period (opt: annual|quarter), limit (opt)',
        execute: async (p) => this.fmpService.getIncomeStatement(
          (p.ticker || '').toUpperCase(),
          (p.period === 'quarter' ? 'quarter' : 'annual'),
          this.parseIntParam(p.limit, 5),
        )
      },
      {
        name: 'get_balance_sheet',
        description: 'Get balance sheet (assets, liabilities, debt, equity, cash).',
        parameters: 'ticker (req), period (opt: annual|quarter), limit (opt)',
        execute: async (p) => this.fmpService.getBalanceSheet(
          (p.ticker || '').toUpperCase(),
          (p.period === 'quarter' ? 'quarter' : 'annual'),
          this.parseIntParam(p.limit, 5),
        )
      },
      {
        name: 'get_cash_flow',
        description: 'Get cash flow statement.',
        parameters: 'ticker (req), period (opt: annual|quarter), limit (opt)',
        execute: async (p) => this.fmpService.getCashFlowStatement(
          (p.ticker || '').toUpperCase(),
          (p.period === 'quarter' ? 'quarter' : 'annual'),
          this.parseIntParam(p.limit, 5),
        )
      },
      {
        name: 'get_technical_indicator',
        description: 'Get technical indicator values from FMP.',
        parameters: 'ticker (req), type (req: rsi|sma|ema|macd|bollinger|adx), period (opt)',
        execute: async (p) => this.fmpService.getTechnicalIndicators(
          (p.ticker || '').toUpperCase(),
          (p.type || 'rsi').toLowerCase(),
          this.parseIntParam(p.period, 14),
        )
      },
      {
        name: 'get_dcf_valuation',
        description: 'Get DCF (discounted cash flow) intrinsic value estimate from FMP.',
        parameters: 'ticker (req)',
        execute: async (p) => this.fmpService.getDcfValuation((p.ticker || '').toUpperCase())
      },
      {
        name: 'get_analyst_price_targets',
        description: 'Get analyst price target history.',
        parameters: 'ticker (req)',
        execute: async (p) => this.fmpService.getAnalystPriceTargets((p.ticker || '').toUpperCase())
      },
      {
        name: 'get_dividend_history',
        description: 'Get historical dividend payments.',
        parameters: 'ticker (req)',
        execute: async (p) => this.fmpService.getDividendHistory((p.ticker || '').toUpperCase())
      },
      {
        name: 'get_earnings_history',
        description: 'Get historical EPS actuals vs estimates.',
        parameters: 'ticker (req), limit (opt)',
        execute: async (p) => this.fmpService.getHistoricalEarnings(
          (p.ticker || '').toUpperCase(),
          this.parseIntParam(p.limit, 10),
        )
      },
      {
        name: 'get_sec_filings',
        description: 'Get recent SEC filings.',
        parameters: 'ticker (req), limit (opt)',
        execute: async (p) => this.fmpService.getSecFilings(
          (p.ticker || '').toUpperCase(),
          this.parseIntParam(p.limit, 10),
        )
      },
      {
        name: 'get_institutional_ownership',
        description: 'Get institutional holders and their position sizes.',
        parameters: 'ticker (req)',
        execute: async (p) => this.fmpService.getInstitutionalOwnership((p.ticker || '').toUpperCase())
      },
      {
        name: 'run_swarm_analysis',
        description: 'Run parallel multi-agent swarm analysis for a specific ticker.',
        parameters: 'ticker (req)',
        execute: async (p) => this.orchestrator.multiAgentAnalysis((p.ticker || '').toUpperCase())
      },
      {
        name: 'get_massive_historical_data',
        description: 'Get 2 years of daily historical price data for a ticker from Massive.',
        parameters: 'ticker (req)',
        execute: async (p) => this.priceService.fetchMassiveHistory((p.ticker || '').toUpperCase())
      },
      {
        name: 'trigger_nlp_training',
        description: 'Trigger the NLP fine-tuning job for the sentiment model in the background.',
        parameters: '',
        execute: async () => {
          const nlpUrl = process.env.NLP_SERVICE_URL || 'http://localhost:8000'
          const resp = await axios.post(`${nlpUrl}/train`, {}, { timeout: 15000 })
          return resp.data
        }
      },
      {
        name: 'run_ml_prediction',
        description: 'Predicts the next price direction (up/down) using a trained Random Forest model. Requires an array of historical price dictionary objects with open, high, low, close.',
        parameters: 'data (req: list of dicts)',
        execute: async (p) => {
          return this.priceService.runMlPrediction(p.data || [])
        }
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
