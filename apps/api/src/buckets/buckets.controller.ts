import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { ApiKeyScopeGuard } from '../auth/api-key-scope.guard'
import { ApiKeyScopes } from '../auth/api-key-scopes.decorator'
import { CurrentUser } from '../auth/current-user.decorator'
import { SessionUser } from '../auth/auth.service'
import { SessionAuthGuard } from '../auth/session-auth.guard'
import { BucketsService, SavePlanInput } from './buckets.service'
import type { RebalanceFrequency } from '../quant/backtest-engine'

@ApiTags('buckets')
@Controller('api/buckets')
@UseGuards(SessionAuthGuard, ApiKeyScopeGuard)
export class BucketsController {
  constructor(private buckets: BucketsService) {}

  @ApiOperation({ summary: 'Starter bucket templates (educational, not advice)' })
  @Get('templates')
  @ApiKeyScopes('portfolio:read')
  templates() {
    return this.buckets.templates()
  }

  @Get()
  @ApiKeyScopes('portfolio:read')
  list(@CurrentUser() user: SessionUser) {
    return this.buckets.list(user.id)
  }

  @ApiOperation({ summary: 'Create or update a bucket plan by name' })
  @Post()
  @ApiKeyScopes('portfolio:write')
  save(@Body() body: SavePlanInput, @CurrentUser() user: SessionUser) {
    return this.buckets.save(user.id, body)
  }

  @Delete(':id')
  @ApiKeyScopes('portfolio:write')
  remove(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    return this.buckets.remove(user.id, id)
  }

  @ApiOperation({ summary: 'Compare a plan with your holdings; pass newMoney to see where a deposit should go' })
  @Get(':id/analysis')
  @ApiKeyScopes('portfolio:read')
  analyze(@Param('id') id: string, @Query('newMoney') newMoney: string | undefined, @CurrentUser() user: SessionUser) {
    return this.buckets.analyze(user.id, id, newMoney ? Number(newMoney) : undefined)
  }

  @ApiOperation({ summary: "Backtest the plan's target mix against SPY" })
  @Post(':id/backtest')
  @ApiKeyScopes('portfolio:read')
  backtest(
    @Param('id') id: string,
    @Body() body: { years?: number; rebalance?: RebalanceFrequency; initialCapital?: number },
    @CurrentUser() user: SessionUser,
  ) {
    return this.buckets.backtest(user.id, id, body ?? {})
  }
}
