import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  InternalServerErrorException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common'
import { RulesService } from './rules.service'
import type { CreateRuleDto, UpdateRuleDto, RuleType } from './rules.service'

/**
 * REST controller for managing custom alert rules.
 *
 * Endpoints:
 * - GET    /api/rules              — List all rules
 * - GET    /api/rules/:id          — Get a single rule
 * - POST   /api/rules              — Create a new rule
 * - PATCH  /api/rules/:id          — Update a rule
 * - DELETE /api/rules/:id          — Delete a rule
 * - PATCH  /api/rules/:id/toggle   — Toggle rule active state
 * - POST   /api/rules/evaluate     — Manually trigger rule evaluation
 */
@Controller('api/rules')
export class RulesController {
  constructor(private rulesService: RulesService) {}

  /**
   * GET /api/rules — List all rules with optional filters.
   * Query params: ticker, isActive, ruleType
   */
  @Get()
  async getRules(
    @Query('ticker') ticker?: string,
    @Query('isActive') isActive?: string,
    @Query('ruleType') ruleType?: RuleType,
  ) {
    return this.rulesService.getRules({
      ticker,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
      ruleType,
    })
  }

  /**
   * GET /api/rules/:id — Get a single rule by ID.
   */
  @Get(':id')
  async getRule(@Param('id') id: string) {
    const rule = await this.rulesService.getRule(id)
    if (!rule) {
      return { error: `Rule ${id} not found` }
    }
    return rule
  }

  /**
   * POST /api/rules — Create a new alert rule.
   * Body: { name, ticker?, ruleType, threshold, ticker2?, isActive?, cooldownMin? }
   */
  @Post()
  async createRule(@Body() body: CreateRuleDto) {
    if (!body.name || !body.ruleType || body.threshold == null) {
      return { error: 'Required fields: name, ruleType, threshold' }
    }

    const validTypes: RuleType[] = [
      'signal_score_above',
      'price_above',
      'price_below',
      'rsi_below',
      'rsi_above',
      'volume_spike',
      'multi_factor_above',
      'correlation_break',
    ]

    if (!validTypes.includes(body.ruleType)) {
      return { error: `ruleType must be one of: ${validTypes.join(', ')}` }
    }

    if (body.ruleType === 'correlation_break' && !body.ticker2) {
      return { error: 'correlation_break rules require ticker2' }
    }

    if (body.ruleType !== 'correlation_break' && !body.ticker) {
      return { error: 'This rule type requires a ticker (except correlation_break which needs both tickers)' }
    }

    return this.rulesService.createRule(body)
  }

  /**
   * PATCH /api/rules/:id — Update an existing rule.
   */
  @Patch(':id')
  async updateRule(@Param('id') id: string, @Body() body: UpdateRuleDto) {
    try {
      return await this.rulesService.updateRule(id, body)
    } catch (err) {
      throw new InternalServerErrorException(
        err instanceof Error ? err.message : 'Failed to update rule',
      )
    }
  }

  /**
   * DELETE /api/rules/:id — Delete a rule.
   */
  @Delete(':id')
  async deleteRule(@Param('id') id: string) {
    try {
      await this.rulesService.deleteRule(id)
      return { success: true, message: `Rule ${id} deleted` }
    } catch (err) {
      throw new InternalServerErrorException(
        err instanceof Error ? err.message : 'Failed to delete rule',
      )
    }
  }

  /**
   * PATCH /api/rules/:id/toggle — Toggle rule active/inactive.
   */
  @Patch(':id/toggle')
  async toggleRule(@Param('id') id: string) {
    try {
      return await this.rulesService.toggleRule(id)
    } catch (err) {
      throw new InternalServerErrorException(
        err instanceof Error ? err.message : 'Failed to toggle rule',
      )
    }
  }

  /**
   * POST /api/rules/evaluate — Manually trigger rule evaluation.
   */
  @Post('evaluate')
  async evaluateRules() {
    const result = await this.rulesService.manualEvaluate()
    return { success: true, ...result }
  }
}
