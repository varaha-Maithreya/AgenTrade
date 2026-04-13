import { Controller, Get } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Controller('api/multifactor')
export class MultiFactorController {
  constructor(
    private prisma: PrismaService,
  ) {}

  @Get('top')
  async getTop() {
    const since = new Date(Date.now() - 48 * 60 * 60 * 1000)
    return this.prisma.multiFactorScore.findMany({
      where: { computedAt: { gte: since } },
      orderBy: { finalScore: 'desc' },
      take: 20,
    })
  }
}