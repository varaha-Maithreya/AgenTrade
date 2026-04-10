import { Module } from '@nestjs/common'
import { MultiFactorService } from './multifactor.service'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  providers: [MultiFactorService, PrismaService],
  exports:   [MultiFactorService],
})
export class MultiFactorModule {}