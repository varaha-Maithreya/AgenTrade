import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { ChatService } from './chat/chat.service'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { Logger } from '@nestjs/common'

async function bootstrap() {
  // 1. Create a NestJS application context (non-HTTP)
  // We disable the default logger or redirect it to stderr so it doesn't break the MCP stdio protocol
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'], // We'll override below
  })

  const chatService = app.get(ChatService)
  const logger = new Logger('MCPServer')

  // 2. Initialize the MCP Server
  const server = new Server(
    {
      name: 'AgenTrade-Geospatial-Terminal',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  )

  // 3. Register Tool Discovery
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const tools = chatService.getMcpTools()
    return {
      tools: tools.map(t => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    }
  })

  // 4. Register Tool Execution
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params
    
    try {
      logger.log(`MCP Call: ${name} with args: ${JSON.stringify(args)}`)
      const result = await chatService.executeToolDirect(name, (args as any) || {})
      
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
          },
        ],
      }
    } catch (error: any) {
      logger.error(`MCP Error in ${name}: ${error.message}`)
      return {
        content: [
          {
            type: 'text',
            text: `Error: ${error.message}`,
          },
        ],
        isError: true,
      }
    }
  })

  // 5. Connect via Stdio
  const transport = new StdioServerTransport()
  await server.connect(transport)
  
  // Keep alive
  process.on('SIGINT', async () => {
    await server.close()
    await app.close()
    process.exit(0)
  })

  // Log status to stderr so it doesn't interfere with stdio transport
  console.error('AgenTrade MCP Server is running on stdio')
}

bootstrap().catch((err) => {
  console.error('Failed to start AgenTrade MCP Server:', err)
  process.exit(1)
})
