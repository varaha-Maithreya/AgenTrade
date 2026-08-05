import { Controller, Post, Get, Delete, Param, Body, Logger, Query, ValidationPipe } from '@nestjs/common'
import { ChatService } from './chat.service'
import { MemoryService } from './memory.service'
import { BenchmarkService } from './benchmark.service'
import { GroupChatQueueService } from './group-chat.queue.service'
import { GroupSessionManager } from './group-session.manager'
import { InboundGroupMessageDto } from './dto/inbound-group-message.dto'

@Controller('api/chat')
export class ChatController {
  private readonly logger = new Logger(ChatController.name)

  constructor(
    private chatService: ChatService,
    private memoryService: MemoryService,
    private benchmarkService: BenchmarkService,
    private groupQueueService: GroupChatQueueService,
    private groupSessionManager: GroupSessionManager,
  ) {}

  /**
   * POST /api/chat/groups/inbound
   * Inbound message entrypoint for transport adapters (e.g. WhatsApp).
   * Messages are queued and processed in sequence per group.
   */
  @Post('groups/inbound')
  async inboundGroupMessage(
    @Body(new ValidationPipe({ whitelist: true, transform: true })) body: InboundGroupMessageDto,
  ) {
    return this.groupQueueService.enqueueInbound(body)
  }

  /**
   * GET /api/chat/groups/:groupId/messages
   * Retrieve persisted mirrored messages for a group.
   */
  @Get('groups/:groupId/messages')
  async getGroupMessages(
    @Param('groupId') groupId: string,
    @Query('limit') limit?: string,
  ) {
    const take = limit ? Math.max(1, Math.min(parseInt(limit, 10) || 50, 200)) : 50
    const messages = await this.memoryService.getGroupMessages(groupId, take)
    return { groupId, messages, count: messages.length }
  }

  /**
   * GET /api/chat/groups/:groupId/session
   * Returns current persistent group session state.
   */
  @Get('groups/:groupId/session')
  async getGroupSession(@Param('groupId') groupId: string) {
    const session = await this.groupSessionManager.getOrCreate(groupId)
    return { groupId, session }
  }

  /**
   * POST /api/chat
   * Main chat endpoint — send a message, get AI analysis back.
   * The LLM can call any AgenTrade tool to gather data.
   * Stores conversation in Redis memory.
   */
  @Post()
  async chat(@Body() body: {
    message: string
    userId?: string
    sessionId?: string
    history?: { role: string; content: string }[]
  }) {
    if (!body.message?.trim()) {
      return { error: 'Message is required' }
    }

    const userId = body.userId || 'anonymous'
    const sessionId = body.sessionId || this.generateId()

    await this.memoryService.addMessage(userId, sessionId, {
      role: 'user',
      content: body.message,
      timestamp: Date.now(),
    })

    const history = body.history?.length
      ? body.history
      : await this.memoryService.getHistory(userId, sessionId, 10)
    const result = await this.chatService.chat(body.message, history, userId, sessionId)

    await this.memoryService.addMessage(userId, sessionId, {
      role: 'assistant',
      content: result.response,
      timestamp: Date.now(),
    })

    return {
      ...result,
      sessionId,
    }
  }

  /**
   * GET /api/chat/mcp/tools
   * Returns MCP-compatible tool manifest — name, description, inputSchema for each tool.
   * Clients use this to know what tools are available for function-calling.
   */
  @Get('mcp/tools')
  getMcpTools() {
    return { tools: this.chatService.getMcpTools() }
  }

  /**
   * POST /api/chat/ticker
   * Ticker-aware chat: auto-injects signals, technical, news, fundamentals as context.
   * Body: { message, ticker, history? }
   */
  @Post('ticker')
  async tickerChat(@Body() body: {
    message: string
    ticker: string
    sessionId?: string
    history?: { role: string; content: string }[]
  }) {
    if (!body.message?.trim()) return { error: 'Message is required' }
    if (!body.ticker?.trim()) return { error: 'Ticker is required' }

    const sessionId = body.sessionId || this.generateId()
    const result = await this.chatService.tickerChat(
      body.message,
      body.ticker.toUpperCase(),
      body.history ?? [],
      'anonymous',
      sessionId
    )
    return { ...result, ticker: body.ticker.toUpperCase(), sessionId }
  }

  /**
   * POST /api/chat/quick
   * One-shot analysis for a ticker — gathers all data and returns a recommendation.
   */
  @Post('quick')
  async quickAnalysis(@Body() body: { ticker: string }) {
    if (!body.ticker?.trim()) {
      return { error: 'Ticker is required' }
    }
    const response = await this.chatService.quickAnalysis(body.ticker.toUpperCase())
    return { ticker: body.ticker.toUpperCase(), analysis: response, timestamp: new Date().toISOString() }
  }

  /**
   * GET /api/chat/sessions
   * List all conversation sessions for a user.
   */
  @Get('sessions')
  async listSessions(@Query('userId') userId?: string) {
    const uid = userId || 'anonymous'
    const sessions = await this.memoryService.listSessions(uid)
    return { userId: uid, sessions }
  }

  /**
   * GET /api/chat/sessions/:sessionId
   * Get conversation history for a specific session.
   */
  @Get('sessions/:sessionId')
  async getSessionHistory(
    @Param('sessionId') sessionId: string,
    @Query('userId') userId?: string,
    @Query('limit') limit?: string,
  ) {
    const uid = userId || 'anonymous'
    const history = await this.memoryService.getHistory(uid, sessionId, limit ? parseInt(limit, 10) : 50)
    return { userId: uid, sessionId, history, messageCount: history.length }
  }

  /**
   * DELETE /api/chat/sessions/:sessionId
   * Delete a conversation session.
   */
  @Delete('sessions/:sessionId')
  async deleteSession(
    @Param('sessionId') sessionId: string,
    @Query('userId') userId?: string,
  ) {
    const uid = userId || 'anonymous'
    await this.memoryService.deleteSession(uid, sessionId)
    return { success: true, sessionId }
  }

  /**
   * GET /api/chat/sessions/:sessionId/summary
   * Get auto-generated summary for a conversation session.
   */
  @Get('sessions/:sessionId/summary')
  async getSessionSummary(
    @Param('sessionId') sessionId: string,
    @Query('userId') userId?: string,
  ) {
    const uid = userId || 'anonymous'
    const summary = await this.memoryService.getSessionSummary(uid, sessionId)
    return { userId: uid, sessionId, summary }
  }

  /**
   * GET /api/chat/sessions/:sessionId/activity
   * Get current activity/thinking step for a session.
   */
  @Get('sessions/:sessionId/activity')
  async getSessionActivity(
    @Param('sessionId') sessionId: string,
    @Query('userId') userId?: string,
  ) {
    const uid = userId || 'anonymous'
    const activity = await this.memoryService.getActivity(uid, sessionId)
    return { sessionId, activity: activity || 'Processing...' }
  }

  /**
   * GET /api/chat/status
   * Returns LLM availability, current model, and usage/quota stats.
   */
  @Get('status')
  async getStatus() {
    return this.chatService.getStatus()
  }

  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
  }

  /**
   * POST /api/chat/benchmark/run
   * Run benchmark for a specific model.
   */
  @Post('benchmark/run')
  async runBenchmark(@Body() body: { model?: string }) {
    const model = body.model || 'gemma-4-31b-it'
    try {
      const results = await this.benchmarkService.runBenchmark(model)
      return { model, results }
    } catch (err: any) {
      this.logger.error(`Benchmark failed for ${model}: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * POST /api/chat/train-nlp
   * Trigger the NLP fine-tuning job
   */
  @Post('train-nlp')
  async triggerNlpTraining() {
    try {
      const nlpUrl = process.env.NLP_SERVICE_URL || 'http://localhost:8000'
      const axios = require('axios')
      const resp = await axios.post(`${nlpUrl}/train`, {}, { timeout: 15000 })
      return resp.data
    } catch (err: any) {
      this.logger.error(`NLP training trigger failed: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * POST /api/chat/benchmark/all
   * Run benchmarks for all available models.
   */
  @Post('benchmark/all')
  async runAllBenchmarks() {
    try {
      const results = await this.benchmarkService.runAllBenchmarks()
      return { totalResults: results.length, results }
    } catch (err: any) {
      this.logger.error(`All benchmarks failed: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * GET /api/chat/benchmark/results
   * Get benchmark results, optionally filtered by model and task.
   */
  @Get('benchmark/results')
  async getBenchmarkResults(
    @Query('model') model?: string,
    @Query('task') task?: string,
  ) {
    try {
      const results = await this.benchmarkService.getResults(model, task)
      return { results, total: results.length }
    } catch (err: any) {
      this.logger.error(`Failed to get benchmark results: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * GET /api/chat/benchmark/recommend
   * Recommend the best model for a specific task.
   */
  @Get('benchmark/recommend')
  async recommendModel(@Query('task') task: string) {
    if (!task) {
      return { error: 'Task parameter required (sentiment, summarization, qa, general)' }
    }
    try {
      const bestModel = await this.benchmarkService.getBestModel(task)
      return { task, recommendedModel: bestModel }
    } catch (err: any) {
      this.logger.error(`Failed to recommend model for ${task}: ${err.message}`)
      return { error: err.message }
    }
  }
}
