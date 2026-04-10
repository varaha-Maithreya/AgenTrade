import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common'
import { LearningService } from './learning.service'
import { BayesianService } from './bayesian.service'

@Controller('api/learning')
export class LearningController {
  constructor(
    private learningService: LearningService,
    private bayesianService: BayesianService,
  ) {}

  /** GET /api/learning/accuracy — signal prediction accuracy history */
  @Get('accuracy')
  async getAccuracy(@Query('days') days?: string) {
    return this.learningService.getAccuracyHistory(days ? parseInt(days) : 30)
  }

  /** GET /api/learning/weights — recommended weight adjustments */
  @Get('weights')
  async getWeightRecommendations() {
    return this.learningService.getWeightRecommendations()
  }

  /** POST /api/learning/evaluate — manually trigger accuracy evaluation */
  @Post('evaluate')
  async evaluate() {
    await this.learningService.evaluateSignalAccuracy()
    return { success: true, message: 'Evaluation complete' }
  }

  // ── Bayesian Learning endpoints ──

  /** GET /api/learning/bayesian — all Bayesian learning data, optionally filtered by category */
  @Get('bayesian')
  async getBayesianData(@Query('category') category?: string) {
    return this.bayesianService.getLearningData(category)
  }

  /** GET /api/learning/bayesian/summary — summary of Bayesian learning across all categories */
  @Get('bayesian/summary')
  async getBayesianSummary() {
    return this.bayesianService.getSummary()
  }

  /** GET /api/learning/bayesian/weights — suggested weight adjustments from Bayesian analysis */
  @Get('bayesian/weights')
  async getBayesianWeights() {
    return this.bayesianService.getWeightRecommendations()
  }

  /** GET /api/learning/bayesian/:category/:value — get posterior accuracy for a specific category */
  @Get('bayesian/:category/:value')
  async getPosteriorAccuracy(
    @Param('category') category: string,
    @Param('value') value: string,
  ) {
    const accuracy = await this.bayesianService.getPosteriorAccuracy(category, value)
    return { category, categoryValue: value, posteriorAccuracy: accuracy }
  }

  /** POST /api/learning/bayesian/record — manually record an observation */
  @Post('bayesian/record')
  async recordObservation(
    @Body() body: { category: string; categoryValue: string; correct: boolean },
  ) {
    if (!body.category || !body.categoryValue || body.correct === undefined) {
      return { error: 'Required: category, categoryValue, correct' }
    }
    await this.bayesianService.recordObservation(body.category, body.categoryValue, body.correct)
    return { success: true }
  }

  /** POST /api/learning/bayesian/update — manually trigger Bayesian update */
  @Post('bayesian/update')
  async runBayesianUpdate() {
    await this.bayesianService.runBayesianUpdate()
    return { success: true, message: 'Bayesian update complete' }
  }

  /** DELETE /api/learning/bayesian/:category — reset learning data for a category */
  @Delete('bayesian/:category')
  async resetCategory(@Param('category') category: string) {
    const result = await this.bayesianService.resetCategory(category)
    return { success: true, ...result }
  }
}
