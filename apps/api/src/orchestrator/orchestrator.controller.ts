import { Controller, Get, Post, Body, Query, Logger } from '@nestjs/common'
import { OrchestratorService } from './orchestrator.service'
import { PlannerService } from './planner.service'

@Controller('api/orchestrator')
export class OrchestratorController {
  private readonly logger = new Logger(OrchestratorController.name)

  constructor(
    private orchestratorService: OrchestratorService,
    private plannerService: PlannerService,
  ) {}

  /** POST /api/orchestrator/analyze — multi-agent analysis */
  @Post('analyze')
  async multiAgentAnalysis(@Body() body: { ticker: string }) {
    if (!body.ticker) return { error: 'Ticker required' }
    return this.orchestratorService.multiAgentAnalysis(body.ticker.toUpperCase())
  }

  /** GET /api/orchestrator/symbolic?ticker=NVDA — rule-based analysis */
  @Get('symbolic')
  async symbolicAnalysis(@Query('ticker') ticker: string) {
    if (!ticker) return { error: 'Ticker required' }
    return this.orchestratorService.symbolicAnalysis(ticker.toUpperCase())
  }

  /**
   * POST /api/orchestrator/plan
   * Create and execute a plan for a complex query.
   */
  @Post('plan')
  async createAndExecutePlan(@Body() body: { query: string }) {
    if (!body.query) return { error: 'Query required' }

    try {
      this.logger.log(`Creating plan for query: ${body.query}`)
      const plan = await this.plannerService.createPlan(body.query)
      const results = await this.plannerService.executePlan(plan)
      const reflection = await this.plannerService.reflect(plan, JSON.stringify(results))

      const finalAnswer = results
        .filter((r) => r.step.status === 'completed')
        .map((r) => `**${r.step.task}** (${r.step.agent}):\n${r.output}`)
        .join('\n\n')

      await this.plannerService.savePlan(body.query, plan)

      return {
        plan: {
          id: plan.id,
          query: plan.query,
          steps: plan.steps,
          status: plan.status,
        },
        results: results.map((r) => ({
          step: r.step.order,
          task: r.step.task,
          agent: r.step.agent,
          status: r.step.status,
          output: r.output.slice(0, 500),
        })),
        reflection,
        finalAnswer: finalAnswer.slice(0, 3000),
      }
    } catch (err: any) {
      this.logger.error(`Plan execution failed: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * GET /api/orchestrator/plans
   * List recent plans.
   */
  @Get('plans')
  async getRecentPlans(@Query('limit') limit?: string) {
    try {
      const plans = await this.plannerService.getRecentPlans(limit ? parseInt(limit) : 20)
      return { plans, total: plans.length }
    } catch (err: any) {
      this.logger.error(`Failed to get recent plans: ${err.message}`)
      return { error: err.message }
    }
  }

  /**
   * POST /api/orchestrator/reflect
   * Reflect on a completed task.
   */
  @Post('reflect')
  async reflect(@Body() body: { query: string; result: string }) {
    if (!body.query || !body.result) {
      return { error: 'Query and result required' }
    }

    try {
      const plan = await this.plannerService.createPlan(body.query)
      const reflection = await this.plannerService.reflect(plan, body.result)
      return { reflection }
    } catch (err: any) {
      this.logger.error(`Reflection failed: ${err.message}`)
      return { error: err.message }
    }
  }
}
