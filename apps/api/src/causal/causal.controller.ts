import { Controller, Get, Post, Body, Query } from '@nestjs/common'
import { CausalService } from './causal.service'

@Controller('api/macro')
export class CausalController {
  constructor(private causalService: CausalService) {}

  // GET /api/macro/analyses
  @Get('analyses')
  async getAnalyses(@Query('limit') limit?: string) {
    return this.causalService.getRecentAnalyses(
      limit ? parseInt(limit) : 10
    )
  }

  // POST /api/macro/analyze
  // Body: { title, eventType, severity }
  @Post('analyze')
  async analyze(@Body() body: {
    title:     string
    eventType: string
    severity:  string
  }) {
    return this.causalService.analyzeMacroEvent(body)
  }

  // POST /api/macro/auto-detect
  // Scans recent high-severity articles and auto-analyzes them
  @Post('auto-detect')
  async autoDetect() {
    await this.causalService.detectAndAnalyzeHighSeverityEvents()
    return { success: true, message: 'Auto-detection complete' }
  }

  // GET /api/macro/graph
  // Fetch Neo4j graph nodes and edges for an event title
  @Get('graph')
  async getGraphData(@Query('title') title: string) {
    if (!title) return { nodes: [], links: [] }
    return this.causalService.getGraphDataForEvent(title)
  }

  // GET /api/macro/nodes
  // Fetch all recent geospatial nodes from Neo4j
  @Get('nodes')
  async getNodes(@Query('hours') hours?: string) {
    return this.causalService.getGeospatialNodes(
      hours ? parseInt(hours) : 24
    )
  }

  // POST /api/macro/seed
  // Populates the Neo4j globe with synthetic geopolitical events
  @Post('seed')
  async seedGlobe() {
    await this.causalService.seedSyntheticEvents()
    return { success: true, message: 'Seeded events into Neo4j globe' }
  }
  }