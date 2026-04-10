import { Module } from '@nestjs/common'
import { LearningService } from './learning.service'
import { BayesianService } from './bayesian.service'
import { LearningController } from './learning.controller'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  controllers: [LearningController],
  providers:   [LearningService, BayesianService, PrismaService],
  exports:     [LearningService, BayesianService],
})
export class LearningModule {}
