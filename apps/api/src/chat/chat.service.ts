import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'
import { MemoryService } from './memory.service'
import { RegressionService } from '../quant/regression.service'
import { HMMService } from '../quant/hmm.service'
import { BacktestService } from '../quant/backtest.service'
import { QuantService } from '../quant/quant.service'
import { GarchService } from '../quant/garch.service'
import { KalmanService } from '../quant/kalman.service'
import { OptionsPricingService } from '../quant/options.service'
import { RiskService } from '../risk/risk.service'
import { InsiderService } from '../insider/insider.service'
import { CausalService } from '../causal/causal.service'
import { FredService } from '../ingestion/sources/fred/fred.service'
import { SearchService } from '../search/search.service'
import { WebullService } from '../webull/webull.service'
import { WebullRagService } from '../webull/webull-rag.service'
import { DataSourceManager } from '../data-sources/data-source.manager'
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
    private quantService: QuantService,
    private garchService: GarchService,
    private kalmanService: KalmanService,
    private optionsService: OptionsPricingService,
    private riskService: RiskService,
    private insiderService: InsiderService,
    private causalService: CausalService,
    private fredService: FredService,
    private searchService: SearchService,
    private webullService: WebullService,
    private webullRag: WebullRagService,
    private dataSourceManager: DataSourceManager,
    private memory: MemoryService,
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
        name: 'web_search',
        description: 'Live web search for latest news/data.',
        parameters: 'query (req)',
        execute: async (p) => this.searchService.webSearch(p.query, 5)
      },
      {
        name: 'get_price',
        description: 'Get latest stock quote.',
        parameters: 'ticker (req)',
        execute: async (p) => this.prisma.stockQuote.findFirst({ where: { ticker: p.ticker?.toUpperCase() }, orderBy: { fetchedAt: 'desc' } })
      },
      {
        name: 'get_garch_volatility',
        description: 'Advanced volatility clustering model.',
        parameters: 'ticker (req)',
        execute: async (p) => this.garchService.analyze(p.ticker?.toUpperCase() || '')
      },
      {
        name: 'get_kalman_trend',
        description: 'Adaptive Bayesian trend filter.',
        parameters: 'ticker (req)',
        execute: async (p) => this.kalmanService.analyze(p.ticker?.toUpperCase() || '')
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
      }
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
}
