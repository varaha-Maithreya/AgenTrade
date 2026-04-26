import { Controller, Get, Post, Delete, Req, Res, Body, Logger } from '@nestjs/common'
import { Request, Response } from 'express'
import { ChatService } from './chat.service'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import {
  StreamableHTTPServerTransport,
} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  isInitializeRequest,
} from '@modelcontextprotocol/sdk/types.js'

@Controller('api/mcp')
export class McpController {
  private readonly logger = new Logger(McpController.name)

  // Per-session transports keyed by Mcp-Session-Id header
  private readonly sessions = new Map<string, StreamableHTTPServerTransport>()

  constructor(private chatService: ChatService) {}

  /** MCP streamable-http — all methods share the same path */
  @Post()
  async handlePost(@Req() req: Request, @Res() res: Response) {
    const sessionId = req.headers['mcp-session-id'] as string | undefined

    // If the client sends a session id we already have, reuse that transport
    if (sessionId && this.sessions.has(sessionId)) {
      const transport = this.sessions.get(sessionId)!
      await transport.handleRequest(req, res, req.body)
      return
    }

    // New session — only allowed for initialize requests
    if (!isInitializeRequest(req.body)) {
      res.status(400).json({ error: 'Expected initialize request for new session' })
      return
    }

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: (id) => {
        this.sessions.set(id, transport)
        this.logger.log(`MCP session opened: ${id}`)
      },
    })

    transport.onclose = () => {
      const id = transport.sessionId
      if (id) {
        this.sessions.delete(id)
        this.logger.log(`MCP session closed: ${id}`)
      }
    }

    const server = this.buildServer()
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  }

  /** SSE stream — GET to receive server-initiated messages */
  @Get()
  async handleGet(@Req() req: Request, @Res() res: Response) {
    const sessionId = req.headers['mcp-session-id'] as string | undefined
    if (!sessionId || !this.sessions.has(sessionId)) {
      res.status(400).json({ error: 'Invalid or missing Mcp-Session-Id' })
      return
    }
    const transport = this.sessions.get(sessionId)!
    await transport.handleRequest(req, res)
  }

  /** Session teardown */
  @Delete()
  async handleDelete(@Req() req: Request, @Res() res: Response) {
    const sessionId = req.headers['mcp-session-id'] as string | undefined
    if (sessionId && this.sessions.has(sessionId)) {
      const transport = this.sessions.get(sessionId)!
      await transport.handleRequest(req, res)
      this.sessions.delete(sessionId)
    } else {
      res.status(404).json({ error: 'Session not found' })
    }
  }

  /** Legacy REST endpoints — kept for backwards compat */
  @Get('tools')
  getTools() {
    return {
      name: 'AgenTrade MCP Server',
      version: '1.0.0',
      tools: this.chatService.getMcpTools(),
    }
  }

  @Post('execute')
  async executeTool(@Body() body: { tool: string; params?: Record<string, string> }) {
    return this.chatService.executeToolDirect(body.tool, body.params || {})
  }

  // ─── Build a fresh MCP Server with all AgenTrade tools ───────────
  private buildServer(): Server {
    const server = new Server(
      { name: 'AgenTrade', version: '1.0.0' },
      { capabilities: { tools: {} } },
    )

    const tools = this.chatService.getMcpTools()

    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: tools.map(t => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    }))

    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params
      try {
        const result = await this.chatService.executeToolDirect(name, (args ?? {}) as Record<string, string>)
        return {
          content: [{ type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result, null, 2) }],
        }
      } catch (err: any) {
        return {
          content: [{ type: 'text', text: `Error: ${err.message}` }],
          isError: true,
        }
      }
    })

    return server
  }

}
