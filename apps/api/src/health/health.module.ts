import { Module } from '@nestjs/common'
import { HttpModule } from '@nestjs/axios'
import { HealthController } from './health.controller'
import { HealthService } from './health.service'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  imports: [HttpModule],
  controllers: [HealthController],
  providers: [HealthService, PrismaService],
  exports: [HealthService],
})
export class HealthModule {}
