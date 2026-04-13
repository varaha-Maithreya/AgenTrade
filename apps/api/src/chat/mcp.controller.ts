import { Controller, Get, Post, Body, Query } from '@nestjs/common'
import { ChatService, McpToolManifest } from './chat.service'
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger'

@ApiTags('mcp')
@Controller('api/mcp')
export class McpController {
  constructor(private chatService: ChatService) {}

  @ApiOperation({ summary: 'Get MCP tool manifest - all available tools for AI agents' })
  @Get('tools')
  getTools() {
    return {
      name: 'AgenTrade MCP Server',
      version: '1.0.0',
      description: 'Quantitative trading intelligence platform - all tools accessible to AI agents',
      tools: this.chatService.getMcpTools(),
    }
  }

  @ApiOperation({ summary: 'Execute a tool directly without chat' })
  @Post('execute')
  async executeTool(@Body() body: { tool: string; params?: Record<string, string> }) {
    return this.chatService.executeToolDirect(body.tool, body.params || {})
  }
}