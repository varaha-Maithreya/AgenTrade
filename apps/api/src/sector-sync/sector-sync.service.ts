import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'
import { FmpService } from '../fmp/fmp.service'

interface FmpScreenerQuery {
  sector: string
  industry?: string
  exchange?: string
  country?: string
  marketCapMoreThan?: number
  limit: number
}

interface FmpCompanyResult {
  symbol: string
  companyName?: string
  marketCap?: number
  sector?: string
  industry?: string
  exchange?: string
  exchangeShortName?: string
  country?: string
  isActivelyTrading?: boolean
}

/**
 * Maps each AgenTrade sector slug to one or more FMP company-screener queries.
 * Multiple queries per sector are merged and deduplicated, then sorted by market cap.
 * Industry names must match FMP's taxonomy exactly.
 */
const SECTOR_FMP_QUERIES: Record<string, FmpScreenerQuery[]> = {
  technology: [
    { sector: 'Technology', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 30 },
  ],
  energy: [
    { sector: 'Energy', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 30 },
  ],
  healthcare: [
    { sector: 'Healthcare', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 30 },
  ],
  defense: [
    { sector: 'Industrials', industry: 'Aerospace & Defense', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 100_000_000, limit: 30 },
  ],
  food_agriculture: [
    { sector: 'Consumer Defensive', industry: 'Farm Products', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 100_000_000, limit: 15 },
    { sector: 'Consumer Defensive', industry: 'Packaged Foods', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 15 },
    { sector: 'Industrials', industry: 'Farm & Heavy Construction Machinery', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 1_000_000_000, limit: 10 },
    { sector: 'Basic Materials', industry: 'Agricultural Inputs', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 10 },
  ],
  finance: [
    { sector: 'Financial Services', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 1_000_000_000, limit: 30 },
  ],
  shipping: [
    { sector: 'Industrials', industry: 'Marine Shipping', exchange: 'NASDAQ,NYSE', marketCapMoreThan: 100_000_000, limit: 15 },
    { sector: 'Industrials', industry: 'Trucking', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 10 },
    { sector: 'Industrials', industry: 'Integrated Freight & Logistics', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 10 },
  ],
  manufacturing: [
    { sector: 'Industrials', industry: 'Specialty Industrial Machinery', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 15 },
    { sector: 'Industrials', industry: 'Electrical Equipment & Parts', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 10 },
    { sector: 'Industrials', industry: 'Industrial Distribution', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 500_000_000, limit: 10 },
  ],
  water_environment: [
    { sector: 'Utilities', industry: 'Utilities - Regulated Water', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 50_000_000, limit: 15 },
    { sector: 'Industrials', industry: 'Waste Management', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 200_000_000, limit: 10 },
  ],
  resources: [
    { sector: 'Basic Materials', exchange: 'NASDAQ,NYSE', marketCapMoreThan: 200_000_000, limit: 30 },
  ],
  consumer: [
    { sector: 'Consumer Cyclical', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 1_000_000_000, limit: 20 },
    { sector: 'Consumer Defensive', exchange: 'NASDAQ,NYSE', country: 'US', marketCapMoreThan: 1_000_000_000, limit: 15 },
  ],
}

@Injectable()
export class SectorSyncService {
  private readonly logger = new Logger(SectorSyncService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly fmp: FmpService,
  ) {}

  /**
   * Weekly cron — runs every Sunday at 02:00 to refresh sector company lists
   * from FMP's company screener API.
   */
  @Cron('0 2 * * 0')
  async scheduledSync(): Promise<void> {
    this.logger.log('Running scheduled weekly sector company sync...')
    await this.syncAll()
  }

  /**
   * Sync all sectors from FMP. Called on startup (when no companies exist)
   * and by the weekly cron. Safe to call multiple times.
   */
  async syncAll(): Promise<{ synced: number; added: number; deactivated: number }> {
    if (!this.fmp.isConfigured()) {
      this.logger.warn('FMP_KEY not configured — cannot sync sector companies dynamically')
      return { synced: 0, added: 0, deactivated: 0 }
    }

    const sectors = await this.prisma.sector.findMany()
    let totalAdded = 0
    let totalDeactivated = 0
    let synced = 0

    for (const sector of sectors) {
      const queries = SECTOR_FMP_QUERIES[sector.slug]
      if (!queries) {
        this.logger.warn(`No FMP mapping found for sector slug "${sector.slug}" — skipping`)
        continue
      }

      try {
        const companies = await this.fetchForSector(queries)
        if (companies.length === 0) {
          this.logger.warn(`FMP returned 0 companies for sector "${sector.name}" — skipping deactivation`)
          continue
        }

        const { added, deactivated } = await this.upsertCompanies(sector.id, companies)
        totalAdded += added
        totalDeactivated += deactivated
        synced++
        this.logger.log(
          `  ${sector.name}: ${companies.length} from FMP → +${added} added, ${deactivated} deactivated`,
        )
      } catch (err) {
        this.logger.error(
          `Failed syncing sector "${sector.name}": ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }

    this.logger.log(
      `Sector sync complete: ${synced}/${sectors.length} sectors, +${totalAdded} companies added, ${totalDeactivated} deactivated`,
    )
    return { synced, added: totalAdded, deactivated: totalDeactivated }
  }

  /**
   * Run multiple FMP screener queries for one sector, deduplicating by ticker
   * and sorting the result by market cap descending.
   */
  private async fetchForSector(queries: FmpScreenerQuery[]): Promise<FmpCompanyResult[]> {
    const seen = new Set<string>()
    const results: FmpCompanyResult[] = []

    for (const query of queries) {
      const params: Record<string, string | number | boolean> = {
        sector: query.sector,
        isActivelyTrading: true,
        limit: query.limit,
      }
      if (query.industry) params.industry = query.industry
      if (query.exchange) params.exchange = query.exchange
      if (query.country) params.country = query.country
      if (query.marketCapMoreThan) params.marketCapMoreThan = query.marketCapMoreThan

      const raw = await this.fmp.getCompanyScreener(params)

      for (const item of raw) {
        if (!item.symbol || seen.has(item.symbol)) continue
        seen.add(item.symbol)
        results.push(item as FmpCompanyResult)
      }
    }

    // FMP doesn't guarantee order — sort by market cap descending
    return results.sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0))
  }

  /**
   * Upsert companies returned by FMP into the sector, then deactivate any
   * existing DB companies in that sector that FMP no longer lists as active.
   */
  private async upsertCompanies(
    sectorId: string,
    fmpCompanies: FmpCompanyResult[],
  ): Promise<{ added: number; deactivated: number }> {
    const liveTickers = new Set(fmpCompanies.map(c => c.symbol))
    let added = 0

    for (const company of fmpCompanies) {
      const ticker = company.symbol
      const name = company.companyName ?? ticker
      const exchange = company.exchangeShortName ?? company.exchange ?? 'NYSE'
      const country = company.country ?? 'US'

      const existing = await this.prisma.company.findUnique({ where: { ticker } })

      if (existing) {
        if (!existing.isActive || existing.sectorId !== sectorId) {
          await this.prisma.company.update({
            where: { ticker },
            data: { isActive: true, sectorId, name, exchange, country },
          })
          if (!existing.isActive) added++
        }
      } else {
        await this.prisma.company.create({
          data: { ticker, name, exchange, country, sectorId, isActive: true },
        })
        added++
      }
    }

    // Deactivate sector members not returned by FMP this cycle
    const deactivateResult = await this.prisma.company.updateMany({
      where: {
        sectorId,
        ticker: { notIn: Array.from(liveTickers) },
        isActive: true,
      },
      data: { isActive: false },
    })

    return { added, deactivated: deactivateResult.count }
  }
}
