import { Module } from '@nestjs/common'
import { MultiFactorService } from './multifactor.service'
import { MultiFactorController } from './multifactor.controller'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  controllers: [MultiFactorController],
  providers: [MultiFactorService, PrismaService],
  exports:   [MultiFactorService],
})
export class MultiFactorModule {}