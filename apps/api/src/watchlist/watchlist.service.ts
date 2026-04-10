import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class WatchlistService {
  constructor(private prisma: PrismaService) {}

  async getThemes() {
    return this.prisma.watchlistTheme.findMany({
      where:   { isActive: true },
      include: { companies: true },
      orderBy: { createdAt: 'desc' },
    })
  }

  async createTheme(data: {
    name:         string
    description?: string
    emoji?:       string
  }) {
    const slug = data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')

    return this.prisma.watchlistTheme.create({
      data: { ...data, slug },
    })
  }

  async addCompany(data: {
    ticker:      string
    name:        string
    themeId?:    string
    thesis?:     string
    targetPrice?:number
    exchange?:   string
    country?:    string
  }) {
    // Check if already in default universe
    const existing = await this.prisma.company.findUnique({
      where: { ticker: data.ticker.toUpperCase() },
    })

    return this.prisma.watchlistCompany.upsert({
      where:  { ticker: data.ticker.toUpperCase() },
      create: {
        ticker:              data.ticker.toUpperCase(),
        name:                data.name,
        themeId:             data.themeId || null,
        thesis:              data.thesis  || null,
        targetPrice:         data.targetPrice || null,
        exchange:            data.exchange || 'NYSE',
        country:             data.country  || 'US',
        isInDefaultUniverse: !!existing,
      },
      update: {
        name:        data.name,
        themeId:     data.themeId    || null,
        thesis:      data.thesis     || null,
        targetPrice: data.targetPrice|| null,
      },
    })
  }

  async removeCompany(ticker: string) {
    return this.prisma.watchlistCompany.update({
      where: { ticker: ticker.toUpperCase() },
      data:  { isActive: false },
    })
  }

  async getWatchlistSignals(limit = 20) {
    return this.prisma.watchlistSignal.findMany({
      orderBy: { generatedAt: 'desc' },
      take:    limit,
    })
  }

  async deleteTheme(id: string) {
    return this.prisma.watchlistTheme.update({
      where: { id },
      data:  { isActive: false },
    })
  }
}