import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { PortfolioService } from './portfolio.service'
import { PortfolioController } from './portfolio.controller'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [PortfolioController],
  providers: [PortfolioService, PrismaService],
})
export class PortfolioModule {}