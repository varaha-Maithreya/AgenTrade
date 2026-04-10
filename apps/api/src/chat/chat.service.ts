import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'
import { RegressionService } from '../quant/regression.service'
import { HMMService } from '../quant/hmm.service'
import { BacktestService } from '../quant/backtest.service'
import { QuantService } from '../quant/quant.service'
import axios from 'axios'

/**
 * AI Chat Service — the "God Mode" interface.
 *
 * Users chat in natural language. Gemini Flash receives the message
 * along with a compressed tool schema. It decides which GeoThread tools to call,
 * executes them, feeds results back to the LLM, and returns a final answer.
 *
 * This is a local MCP-like tool-calling loop:
 *   User message → LLM → tool calls → execute → LLM → response
 */

interface ToolDefinition {
  name: string
  description: string
  parameters: string
  execute: (params: Record<string, string>) => Promise<any>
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
  ) {
    this.tools = this.buildToolRegistry()
  }

  /**
   * Process a user chat message through the LLM tool-calling loop.
   * Supports multi-turn conversation history.
   */
  async chat(message: string, history: { role: string; content: string }[] = []): Promise<ChatResponse> {
    if (!this.gemini.available) {
      return {
        response: "I'm running in offline mode \u2014 the Gemini API key is not configured. To enable AI chat, add GEMINI_API_KEY to your .env file.\n\nI can still help with data queries. Try asking about specific tickers using the analysis endpoints directly.",
        toolsUsed: 0,
        timestamp: new Date().toISOString(),
      }
    }

    const systemPrompt = this.buildSystemPrompt()
    const turns: { role: string; content: string }[] = [
      { role: 'system', content: systemPrompt },
      ...history.slice(-10), // Keep last 10 turns for context
      { role: 'user', content: message },
    ]

    let toolCallCount = 0
    const maxToolCalls = 5 // Safety limit

    while (toolCallCount < maxToolCalls) {
      const llmResponse = await this.callGemini(turns)

      // Check if the LLM wants to call a tool
      const toolCall = this.parseToolCall(llmResponse)

      if (!toolCall) {
        // No tool call — return the final response
        return {
          response: llmResponse,
          toolsUsed: toolCallCount,
          timestamp: new Date().toISOString(),
        }
      }

      // Execute the tool
      this.logger.log(`Tool call: ${toolCall.name}(${JSON.stringify(toolCall.params)})`)
      const toolResult = await this.executeTool(toolCall.name, toolCall.params)

      // Append the tool call and result to conversation
      turns.push({ role: 'assistant', content: llmResponse })
      turns.push({
        role: 'user',
        content: `[TOOL_RESULT:${toolCall.name}]\n${JSON.stringify(toolResult, null, 2).slice(0, 3000)}`,
      })

      toolCallCount++
    }

    // Hit tool limit — ask LLM to summarize
    turns.push({
      role: 'user',
      content: 'You have reached the tool call limit. Summarize your findings based on the data collected so far.',
    })

    const finalResponse = await this.callGemini(turns)
    return {
      response: finalResponse,
      toolsUsed: toolCallCount,
      timestamp: new Date().toISOString(),
    }
  }

  /**
   * Ticker-aware chat: auto-injects signals, technical, news, fundamentals as context.
   */
  async tickerChat(
    message: string,
    ticker: string,
    history: { role: string; content: string }[] = [],
  ): Promise<ChatResponse> {
    if (!this.gemini.available) {
      return {
        response: "I'm running in offline mode \u2014 the Gemini API key is not configured.",
        toolsUsed: 0,
        timestamp: new Date().toISOString(),
      }
    }

    const t = ticker.toUpperCase()
    const [signals, technical, news, fundamentals, multifactor] = await Promise.all([
      this.prisma.signal.findMany({
        where: { ticker: t, generatedAt: { gte: new Date(Date.now() - 86400000) } },
        orderBy: { score: 'desc' },
        take: 5,
        select: { score: true, label: true, explanation: true, generatedAt: true },
      }),
      this.prisma.technicalAnalysis.findFirst({ where: { ticker: t }, orderBy: { computedAt: 'desc' } }),
      this.prisma.article.findMany({
        where: { companies: { some: { ticker: t } }, fetchedAt: { gte: new Date(Date.now() - 86400000) } },
        orderBy: { fetchedAt: 'desc' },
        take: 5,
        select: { title: true, sentimentLabel: true, sentimentScore: true, publishedAt: true },
      }),
      this.prisma.fundamentalData.findFirst({ where: { ticker: t }, orderBy: { fetchedAt: 'desc' } }),
      this.prisma.multiFactorScore.findFirst({ where: { ticker: t }, orderBy: { computedAt: 'desc' } }),
    ])

    const tickerContext = [
      `=== PRE-LOADED CONTEXT: ${t} ===`,
      `SIGNALS (24h): ${JSON.stringify(signals).slice(0, 600)}`,
      `TECHNICAL: ${JSON.stringify(technical).slice(0, 600)}`,
      `NEWS (24h): ${JSON.stringify(news).slice(0, 600)}`,
      `FUNDAMENTALS: ${JSON.stringify(fundamentals).slice(0, 400)}`,
      `MULTI-FACTOR: ${JSON.stringify(multifactor).slice(0, 300)}`,
      `=== END CONTEXT ===`,
    ].join('\n')

    const systemPrompt = this.buildSystemPrompt()
    const turns: { role: string; content: string }[] = [
      { role: 'system', content: `${systemPrompt}\n\n${tickerContext}` },
      ...history.slice(-10),
      { role: 'user', content: message },
    ]

    let toolCallCount = 0
    while (toolCallCount < 5) {
      const llmResponse = await this.callGemini(turns)
      const toolCall = this.parseToolCall(llmResponse)
      if (!toolCall) {
        return { response: llmResponse, toolsUsed: toolCallCount, timestamp: new Date().toISOString() }
      }
      this.logger.log(`Ticker tool call [${t}]: ${toolCall.name}(${JSON.stringify(toolCall.params)})`)
      const toolResult = await this.executeTool(toolCall.name, toolCall.params)
      turns.push({ role: 'assistant', content: llmResponse })
      turns.push({ role: 'user', content: `[TOOL_RESULT:${toolCall.name}]\n${JSON.stringify(toolResult, null, 2).slice(0, 3000)}` })
      toolCallCount++
    }

    turns.push({ role: 'user', content: 'Summarize your findings based on the data collected so far.' })
    const finalResponse = await this.callGemini(turns)
    return { response: finalResponse, toolsUsed: toolCallCount, timestamp: new Date().toISOString() }
  }

  /**
   * Returns the full tool registry in MCP-compatible manifest format.
   */
  getMcpTools(): McpToolManifest[] {
    return this.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      inputSchema: {
        type: 'object' as const,
        properties: this.parseToolParameters(tool.parameters),
        required: [],
      },
    }))
  }

  private parseToolParameters(params: string): Record<string, { type: string; description: string }> {
    if (params === 'none') return {}
    const result: Record<string, { type: string; description: string }> = {}
    for (const part of params.split(',')) {
      const cleaned = part.trim()
      const name = cleaned.split(/\s+/)[0].replace(/[()]/g, '')
      if (name) result[name] = { type: 'string', description: cleaned }
    }
    return result
  }

  /**
   * Quick analysis: combine multiple data sources for a ticker in one shot.
   */
  async quickAnalysis(ticker: string): Promise<string> {
    const [signals, technical, fundamental, insider, regime] = await Promise.all([
      this.tools.find(t => t.name === 'get_signals')!.execute({ ticker }),
      this.tools.find(t => t.name === 'get_technical')!.execute({ ticker }),
      this.tools.find(t => t.name === 'get_fundamentals')!.execute({ ticker }),
      this.tools.find(t => t.name === 'get_insider')!.execute({ ticker }),
      this.tools.find(t => t.name === 'get_regime')!.execute({ ticker }),
    ])

    const context = `Provide a comprehensive trading analysis for ${ticker}:

SIGNALS: ${JSON.stringify(signals).slice(0, 800)}
TECHNICAL: ${JSON.stringify(technical).slice(0, 800)}
FUNDAMENTALS: ${JSON.stringify(fundamental).slice(0, 800)}
INSIDER ACTIVITY: ${JSON.stringify(insider).slice(0, 500)}
MARKET REGIME: ${JSON.stringify(regime).slice(0, 300)}

Give a clear BUY/HOLD/SELL recommendation with:
1. Key thesis (2 sentences)
2. Entry price, stop loss, target
3. Biggest risk
4. Confidence level (low/medium/high)`

    return this.callGemini([
      { role: 'system', content: 'You are an expert institutional trader. Be concise and actionable.' },
      { role: 'user', content: context },
    ])
  }

  private buildSystemPrompt(): string {
    const toolList = this.tools.map(t =>
      `- ${t.name}: ${t.description} | params: ${t.parameters}`
    ).join('\n')

    return `You are GeoThread AI — an expert trading analyst with access to a comprehensive market intelligence platform. You help users analyze stocks, manage portfolios, and understand market dynamics.

AVAILABLE TOOLS (call by writing TOOL_CALL:tool_name|param1=value1|param2=value2):
${toolList}

RULES:
- To use a tool, write exactly: TOOL_CALL:tool_name|param1=value1
- You will receive the result as [TOOL_RESULT:tool_name] in the next message
- Always use tools to get real data before making claims
- Be specific with tickers (always uppercase)
- Give actionable trading insights, not generic advice
- Include numbers, scores, and levels when available
- Think like a Wall Street analyst: risk-first, data-driven`
  }

  private parseToolCall(text: string): { name: string; params: Record<string, string> } | null {
    const match = text.match(/TOOL_CALL:(\w+)(?:\|(.+))?/)
    if (!match) return null

    const name = match[1]
    const params: Record<string, string> = {}

    if (match[2]) {
      for (const pair of match[2].split('|')) {
        const [key, value] = pair.split('=')
        if (key && value) params[key.trim()] = value.trim()
      }
    }

    return { name, params }
  }

  private async executeTool(name: string, params: Record<string, string>): Promise<any> {
    const tool = this.tools.find(t => t.name === name)
    if (!tool) return { error: `Unknown tool: ${name}` }

    try {
      return await tool.execute(params)
    } catch (err: any) {
      return { error: err.message }
    }
  }

  private async callGemini(messages: { role: string; content: string }[]): Promise<string> {
    try {
      const response = await this.gemini.chat(messages, { temperature: 0.3, maxTokens: 2000 })
      return response || 'No response from Gemini.'
    } catch (err: any) {
      const status = err?.response?.status
      this.logger.error(`Gemini error: ${err.message}`)
      if (status === 429) {
        return 'I am rate-limited right now (Gemini free tier: 15 req/min). Please wait 30 seconds and try again.'
      }
      return 'LLM service unavailable. Set GEMINI_API_KEY in your environment.'
    }
  }

  /**
   * Build the complete tool registry — every GeoThread capability as a callable tool.
   */
  private buildToolRegistry(): ToolDefinition[] {
    return [
      {
        name: 'get_overview',
        description: 'Get global market sentiment, sector heatmap, macro events, alerts',
        parameters: 'none',
        execute: async () => {
          const [globalSentiment, sectors, alerts, macroEvents] = await Promise.all([
            this.prisma.signal.aggregate({ _avg: { score: true }, where: { generatedAt: { gte: new Date(Date.now() - 86400000) } } }),
            this.prisma.sector.findMany({ include: { companies: { take: 3, include: { signals: { take: 1, orderBy: { generatedAt: 'desc' } } } } } }),
            this.prisma.alert.findMany({ where: { isRead: false }, take: 5, orderBy: { sentAt: 'desc' } }),
            this.prisma.article.findMany({ where: { eventSeverity: { in: ['high', 'critical'] }, fetchedAt: { gte: new Date(Date.now() - 86400000) } }, take: 5 }),
          ])
          return { globalSentiment: globalSentiment._avg?.score || 50, sectorCount: sectors.length, unreadAlerts: alerts.length, macroEvents: macroEvents.map(a => a.title) }
        },
      },
      {
        name: 'get_signals',
        description: 'Get latest signals for a ticker or all. Returns score, label, headline',
        parameters: 'ticker (optional)',
        execute: async (params) => {
          const where: any = { generatedAt: { gte: new Date(Date.now() - 86400000) } }
          if (params.ticker) where.ticker = params.ticker.toUpperCase()
          return this.prisma.signal.findMany({ where, orderBy: { score: 'desc' }, take: 10, select: { ticker: true, score: true, label: true, explanation: true, generatedAt: true, article: { select: { title: true, sentimentScore: true } } } })
        },
      },
      {
        name: 'get_technical',
        description: 'Get technical analysis: RSI, MACD, Bollinger, SMA, candle patterns',
        parameters: 'ticker (required)',
        execute: async (params) => {
          return this.prisma.technicalAnalysis.findFirst({ where: { ticker: params.ticker?.toUpperCase() }, orderBy: { computedAt: 'desc' } })
        },
      },
      {
        name: 'get_fundamentals',
        description: 'Get P/E, EPS, revenue growth, margins, valuation score',
        parameters: 'ticker (required)',
        execute: async (params) => {
          return this.prisma.fundamentalData.findFirst({ where: { ticker: params.ticker?.toUpperCase() }, orderBy: { fetchedAt: 'desc' } })
        },
      },
      {
        name: 'get_multifactor',
        description: 'Get composite multi-factor score (news + tech + volume + candle + valuation)',
        parameters: 'ticker (required)',
        execute: async (params) => {
          return this.prisma.multiFactorScore.findFirst({ where: { ticker: params.ticker?.toUpperCase() }, orderBy: { computedAt: 'desc' } })
        },
      },
      {
        name: 'get_insider',
        description: 'Get insider buy/sell activity and net sentiment',
        parameters: 'ticker (required)',
        execute: async (params) => {
          const txns = await this.prisma.insiderTransaction.findMany({ where: { ticker: params.ticker?.toUpperCase() }, orderBy: { filingDate: 'desc' }, take: 10 })
          const buys = txns.filter(t => t.transactionType === 'buy').length
          const sells = txns.filter(t => t.transactionType === 'sell').length
          return { buys, sells, sentiment: buys > sells ? 'bullish' : sells > buys ? 'bearish' : 'neutral', recentTransactions: txns.slice(0, 5) }
        },
      },
      {
        name: 'get_portfolio',
        description: 'Get current portfolio holdings and weights',
        parameters: 'none',
        execute: async () => {
          return this.prisma.portfolioHolding.findMany({ include: { company: { include: { sector: true } } } })
        },
      },
      {
        name: 'get_price',
        description: 'Get latest price, change, volume for a ticker',
        parameters: 'ticker (required)',
        execute: async (params) => {
          return this.prisma.stockQuote.findFirst({ where: { ticker: params.ticker?.toUpperCase() }, orderBy: { fetchedAt: 'desc' } })
        },
      },
      {
        name: 'get_news',
        description: 'Get recent news articles, optionally filtered by ticker',
        parameters: 'ticker (optional), limit (optional)',
        execute: async (params) => {
          const where: any = { fetchedAt: { gte: new Date(Date.now() - 86400000) } }
          if (params.ticker) {
            where.companies = { some: { ticker: params.ticker.toUpperCase() } }
          }
          return this.prisma.article.findMany({ where, orderBy: { fetchedAt: 'desc' }, take: parseInt(params.limit || '10'), select: { title: true, sourceName: true, sentimentScore: true, sentimentLabel: true, eventType: true, publishedAt: true } })
        },
      },
      {
        name: 'get_regime',
        description: 'Detect market regime (bull/bear/sideways/crisis) for a ticker',
        parameters: 'ticker (required)',
        execute: async (params) => {
          const ticker = params.ticker?.toUpperCase()
          const history = await this.prisma.priceHistory.findMany({ where: { ticker, date: { gte: new Date(Date.now() - 90 * 86400000) } }, orderBy: { date: 'asc' } })
          if (history.length < 20) return { regime: 'unknown', reason: 'insufficient data' }
          const closes = history.map(h => Number(h.close))
          const returns = closes.slice(1).map((c, i) => (c - closes[i]) / closes[i])
          const recent = returns.slice(-20)
          const vol = Math.sqrt(recent.reduce((a, b) => a + b ** 2, 0) / recent.length) * Math.sqrt(252)
          const sma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20
          const sma50 = closes.slice(-Math.min(50, closes.length)).reduce((a, b) => a + b, 0) / Math.min(50, closes.length)
          const trend = (sma20 - sma50) / sma50
          const regime = vol > 0.35 ? 'crisis' : vol > 0.25 && trend < -0.03 ? 'bear' : trend > 0.03 && vol < 0.2 ? 'bull' : Math.abs(trend) < 0.02 ? 'sideways' : 'transitioning'
          return { regime, volatility: (vol * 100).toFixed(1) + '%', trend: (trend * 100).toFixed(2) + '%' }
        },
      },
      {
        name: 'search_articles',
        description: 'Full-text search across all articles by keyword',
        parameters: 'query (required)',
        execute: async (params) => {
          const query = params.query || ''
          return this.prisma.article.findMany({
            where: { OR: [{ title: { contains: query, mode: 'insensitive' } }, { summary: { contains: query, mode: 'insensitive' } }] },
            orderBy: { fetchedAt: 'desc' }, take: 10,
            select: { title: true, sourceName: true, sentimentScore: true, eventType: true, publishedAt: true, url: true },
          })
        },
      },
      {
        name: 'get_correlation',
        description: 'Get correlation matrix between tickers',
        parameters: 'tickers (comma-separated, required)',
        execute: async (params) => {
          const tickers = (params.tickers || '').split(',').map(t => t.trim().toUpperCase())
          if (tickers.length < 2) return { error: 'Need at least 2 tickers' }
          return this.quantService.getCorrelationMatrix(tickers)
        },
      },
      {
        name: 'get_entry_exit',
        description: 'Get calculated entry points, profit targets, stop loss for a ticker',
        parameters: 'ticker (required)',
        execute: async (params) => {
          const ticker = params.ticker?.toUpperCase()
          const [tech, mf, quote] = await Promise.all([
            this.prisma.technicalAnalysis.findFirst({ where: { ticker }, orderBy: { computedAt: 'desc' } }),
            this.prisma.multiFactorScore.findFirst({ where: { ticker }, orderBy: { computedAt: 'desc' } }),
            this.prisma.stockQuote.findFirst({ where: { ticker }, orderBy: { fetchedAt: 'desc' } }),
          ])
          return { ticker, price: quote ? Number(quote.price) : null, technicalScore: tech ? Number(tech.technicalScore) : null, multiFactorScore: mf ? Number(mf.finalScore) : null, sma20: tech ? Number(tech.sma20) : null, sma50: tech ? Number(tech.sma50) : null, rsi: tech ? Number(tech.rsi14) : null }
        },
      },
      {
        name: 'get_top_stocks',
        description: 'Get top-ranked stocks by multi-factor score',
        parameters: 'limit (optional, default 10)',
        execute: async (params) => {
          return this.prisma.multiFactorScore.findMany({
            orderBy: { finalScore: 'desc' }, take: parseInt(params.limit || '10'),
            select: { ticker: true, finalScore: true, finalLabel: true, confidence: true },
          })
        },
      },
      {
        name: 'web_search',
        description: 'Search the web for real-time financial information',
        parameters: 'query (required)',
        execute: async (params) => {
          // Uses DuckDuckGo HTML search — no API key needed
          try {
            const response = await axios.get('https://html.duckduckgo.com/html/', {
              params: { q: `${params.query} site:reuters.com OR site:cnbc.com OR site:bloomberg.com` },
              timeout: 10000,
              headers: { 'User-Agent': 'GeoThread/1.0' },
            })
            const html = response.data as string
            const results: { title: string; url: string; snippet: string }[] = []
            const resultPattern = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi
            let m
            while ((m = resultPattern.exec(html)) !== null && results.length < 5) {
              results.push({ url: m[1], title: stripTags(m[2]), snippet: stripTags(m[3]) })
            }
            return results.length > 0 ? results : [{ title: 'No results', url: '', snippet: '' }]
          } catch {
            return [{ title: 'Search unavailable', url: '', snippet: '' }]
          }
        },
      },
      {
        name: 'run_regression',
        description: 'Run linear regression price forecast for a ticker. Returns predicted price trend over next 30 days.',
        parameters: 'ticker (required)',
        execute: async (params) => {
          try {
            return await this.regressionService.forecast(
              params.ticker?.toUpperCase() || '',
              90,
              30,
            )
          } catch (err: any) {
            return { error: err.message }
          }
        },
      },
      {
        name: 'run_hmm',
        description: 'Run Hidden Markov Model regime detection for a ticker. Identifies hidden market states (bull/bear).',
        parameters: 'ticker (required)',
        execute: async (params) => {
          try {
            return await this.hmmService.analyze(
              params.ticker?.toUpperCase() || '',
              252,
              2,
            )
          } catch (err: any) {
            return { error: err.message }
          }
        },
      },
      {
        name: 'run_backtest',
        description: 'Run ma_cross strategy backtest for a ticker. Returns Sharpe ratio, max drawdown, win rate.',
        parameters: 'ticker (required)',
        execute: async (params) => {
          try {
            return await this.backtestService.runBacktest({
              ticker: params.ticker?.toUpperCase() || '',
              strategy: 'ma_cross',
              startDate: new Date(Date.now() - 252 * 86400000),
              endDate: new Date(),
              initialCapital: 100000,
            })
          } catch (err: any) {
            return { error: err.message }
          }
        },
      },
    ]
  }
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
}

interface ChatResponse {
  response: string
  toolsUsed: number
  timestamp: string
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
