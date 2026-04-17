import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { FmpService } from '../fmp/fmp.service'

export interface ScreenerRow {
  ticker:      string
  name:        string
  price:       number
  change:      number
  changePct:   number
  volume?:     number | null
  marketCap?:  number | null
  week52High?: number | null
  week52Low?:  number | null
  score?:      number | null
  label?:      string | null
  extra?:      Record<string, unknown>
}

export type VolatilityUniverse = 'combined' | 'most-active' | 'gainers-losers'

@Injectable()
export class ScreenerService {
  private readonly logger = new Logger(ScreenerService.name)

  constructor(
    private prisma: PrismaService,
    private fmpService: FmpService,
  ) {}

  // ── Latest quote per ticker (distinct on ticker, most recent first) ──
  private async latestQuotes(limit: number, orderBy: 'asc' | 'desc', orderField: 'changePct' | 'volume' | 'price') {
    try {
      // Subquery: for each ticker, get the most recent fetchedAt, then join to get full row
      const rows = await this.prisma.$queryRawUnsafe<
        Array<{
          ticker: string
          name:   string
          price:  number
          change: number
          changePct:  number
          volume:     number | null
          avgVolume:  number | null
          marketCap:  number | null
          week52High: number | null
          week52Low:  number | null
        }>
      >(
        `
        SELECT DISTINCT ON (sq.ticker)
          sq.ticker,
          c.name,
          sq.price,
          sq.change,
          sq."changePct",
          sq.volume,
          sq."avgVolume",
          sq."marketCap",
          sq."week52High",
          sq."week52Low"
        FROM "StockQuote" sq
        JOIN "Company" c ON c.ticker = sq.ticker
        WHERE c."isActive" = true
        ORDER BY sq.ticker, sq."fetchedAt" DESC
        `
      )

      const field = orderField === 'changePct' ? 'changePct' : orderField === 'volume' ? 'volume' : 'price'
      const sorted = rows.sort((a, b) => {
        const av = (a as any)[field] ?? 0
        const bv = (b as any)[field] ?? 0
        return orderBy === 'desc' ? bv - av : av - bv
      })
      return sorted.slice(0, limit)
    } catch (err) {
      this.logger.error(`Latest quotes query failed: ${err.message}`)
      return []
    }
  }

  async getGainers(limit = 10): Promise<ScreenerRow[]> {
    // Primary: FMP live data
    if (this.fmpService.isConfigured()) {
      try {
        const fmpData = await this.fmpService.getGainers()
        if (fmpData.length > 0) {
          return fmpData.slice(0, limit).map((r: any) => ({
            ticker: r.symbol ?? r.ticker ?? '',
            name: r.name ?? '',
            price: Number(r.price ?? 0),
            change: Number(r.change ?? 0),
            changePct: Number(r.changesPercentage ?? r.changePct ?? 0),
            volume: r.volume != null ? Number(r.volume) : null,
            marketCap: r.marketCap != null ? Number(r.marketCap) : null,
          }))
        }
      } catch (err) {
        this.logger.warn(`FMP gainers failed: ${err.message}, falling back to DB`)
      }
    }

    // Fallback: local DB
    try {
      const rows = await this.latestQuotes(limit, 'desc', 'changePct')
      const filtered = rows.filter(r => r.changePct != null && r.changePct > 0)

      if (filtered.length === 0) {
        this.logger.debug('Gainers query returned no results')
      }

      return filtered.map(r => ({ 
        ticker: r.ticker, 
        name: r.name, 
        price: r.price, 
        change: r.change, 
        changePct: r.changePct, 
        volume: r.volume, 
        marketCap: r.marketCap 
      }))
    } catch (err) {
      this.logger.error(`Gainers fallback query failed: ${err.message}`)
      return []
    }
  }

  async getLosers(limit = 10): Promise<ScreenerRow[]> {
    // Primary: FMP live data
    if (this.fmpService.isConfigured()) {
      try {
        const fmpData = await this.fmpService.getLosers()
        if (fmpData.length > 0) {
          return fmpData.slice(0, limit).map((r: any) => ({
            ticker: r.symbol ?? r.ticker ?? '',
            name: r.name ?? '',
            price: Number(r.price ?? 0),
            change: Number(r.change ?? 0),
            changePct: Number(r.changesPercentage ?? r.changePct ?? 0),
            volume: r.volume != null ? Number(r.volume) : null,
            marketCap: r.marketCap != null ? Number(r.marketCap) : null,
          }))
        }
      } catch (err) {
        this.logger.warn(`FMP losers failed: ${err.message}, falling back to DB`)
      }
    }

    // Fallback: local DB
    try {
      const rows = await this.latestQuotes(limit, 'asc', 'changePct')
      const filtered = rows.filter(r => r.changePct != null && r.changePct < 0)

      if (filtered.length === 0) {
        this.logger.debug('Losers query returned no results')
      }

      return filtered.map(r => ({ 
        ticker: r.ticker, 
        name: r.name, 
        price: r.price, 
        change: r.change, 
        changePct: r.changePct, 
        volume: r.volume, 
        marketCap: r.marketCap 
      }))
    } catch (err) {
      this.logger.error(`Losers fallback query failed: ${err.message}`)
      return []
    }
  }

  async getHighestVolatility(limit = 10, universe: VolatilityUniverse = 'combined'): Promise<ScreenerRow[]> {
    // TASK 4: This method returns session movers (1-day absolute price change)
    // NOT volatility in the traditional sense (standard deviation, historical vol, etc.)
    // For true volatility, use IV from options or GARCH model. The name is kept for
    // backward compatibility but the clarifying data in extra.sessionMove explains the actual metric.
    
    const clampedLimit = Math.max(1, Math.min(limit || 10, 100))

    // Preferred path: live market movers from FMP, ranked by absolute session move.
    if (this.fmpService.isConfigured()) {
      try {
        const [actives, gainers, losers] = await Promise.all([
          this.fmpService.getMostActive().catch(() => []),
          this.fmpService.getGainers().catch(() => []),
          this.fmpService.getLosers().catch(() => []),
        ])

        const source =
          universe === 'most-active' ? actives :
          universe === 'gainers-losers' ? [...gainers, ...losers] :
          [...actives, ...gainers, ...losers]

        const dedup = new Map<string, ScreenerRow>()
        for (const row of source) {
          const ticker = String(row?.symbol ?? row?.ticker ?? '').toUpperCase()
          if (!ticker) continue
          const changePct = Number(row?.changesPercentage ?? row?.changePercent ?? row?.changePct ?? 0)
          const price = Number(row?.price ?? 0)
          const existing = dedup.get(ticker)

          const normalized: ScreenerRow = {
            ticker,
            name: row?.name ?? row?.companyName ?? ticker,
            price,
            change: Number(row?.change ?? 0),
            changePct,
            volume: row?.volume != null ? Number(row.volume) : null,
            marketCap: row?.marketCap != null ? Number(row.marketCap) : null,
            extra: {
              absChangePct: Math.abs(changePct).toFixed(2),
              sessionMove: 'absolute_1d_change_pct',
              source: 'fmp',
            },
          }

          if (!existing || Math.abs(changePct) > Math.abs(existing.changePct ?? 0)) {
            dedup.set(ticker, normalized)
          }
        }

        const ranked = [...dedup.values()]
          .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))
          .slice(0, clampedLimit)

        if (ranked.length > 0) return ranked
      } catch (err) {
        this.logger.warn(`Session movers screener failed, falling back to DB: ${err}`)
      }
    }

    // Fallback: local DB quotes ranked by absolute changePct.
    try {
      const rows = await this.latestQuotes(400, 'desc', 'changePct')
      return rows
        .map((r) => ({
          ticker: r.ticker,
          name: r.name,
          price: r.price,
          change: r.change,
          changePct: r.changePct,
          volume: r.volume,
          marketCap: r.marketCap,
          extra: {
            absChangePct: Math.abs(r.changePct ?? 0).toFixed(2),
            sessionMove: 'absolute_1d_change_pct',
            source: 'db',
          },
        }))
        .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))
        .slice(0, clampedLimit)
    } catch (err) {
      this.logger.error(`Session movers fallback query failed: ${err.message}`)
      return []
    }
  }

  async getHighVolume(limit = 10): Promise<ScreenerRow[]> {
    try {
      const rows = await this.latestQuotes(100, 'desc', 'volume')
      // Volume ratio = volume / avgVolume. Sort by this.
      const withRatio = rows
        .filter(r => r.volume != null && r.avgVolume != null && r.avgVolume > 0)
        .map(r => ({ ...r, volRatio: (r.volume ?? 0) / (r.avgVolume ?? 1) }))
        .sort((a, b) => b.volRatio - a.volRatio)
        .slice(0, limit)

      if (withRatio.length === 0) {
        this.logger.debug('High volume query returned no results')
      }

      return withRatio.map(r => ({
        ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
        volume: r.volume, marketCap: r.marketCap,
        extra: { volumeRatio: r.volRatio.toFixed(2) },
      }))
    } catch (err) {
      this.logger.error(`High volume query failed: ${err.message}`)
      return []
    }
  }

  async get52wHighs(limit = 10): Promise<ScreenerRow[]> {
    try {
      const rows = await this.latestQuotes(200, 'desc', 'price')
      const filtered = rows
        .filter(r => r.week52High != null && r.week52High > 0 && r.price >= r.week52High * 0.97)
        .slice(0, limit)

      if (filtered.length === 0) {
        this.logger.debug('52-week highs query returned no results')
      }

      return filtered.map(r => ({
        ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
        week52High: r.week52High, week52Low: r.week52Low,
        extra: { pctFrom52High: (((r.price / (r.week52High ?? r.price)) - 1) * 100).toFixed(2) },
      }))
    } catch (err) {
      this.logger.error(`52-week highs query failed: ${err.message}`)
      return []
    }
  }

  async get52wLows(limit = 10): Promise<ScreenerRow[]> {
    try {
      const rows = await this.latestQuotes(200, 'asc', 'price')
      const filtered = rows
        .filter(r => r.week52Low != null && r.week52Low > 0 && r.price <= r.week52Low * 1.03)
        .slice(0, limit)

      if (filtered.length === 0) {
        this.logger.debug('52-week lows query returned no results')
      }

      return filtered.map(r => ({
        ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
        week52High: r.week52High, week52Low: r.week52Low,
        extra: { pctFrom52Low: (((r.price / (r.week52Low ?? r.price)) - 1) * 100).toFixed(2) },
      }))
    } catch (err) {
      this.logger.error(`52-week lows query failed: ${err.message}`)
      return []
    }
  }

  async getAnalystPicks(limit = 10): Promise<ScreenerRow[]> {
    try {
      // Analyst picks = top STRONG_BUY from MultiFactorScore, joined with latest quote
      const scores = await this.prisma.$queryRawUnsafe<
        Array<{
          ticker:     string
          name:       string
          finalScore: number
          finalLabel: string
          confidence: number
          price:      number
          change:     number
          changePct:  number
          marketCap:  number | null
        }>
      >(
        `
        SELECT DISTINCT ON (mf.ticker)
          mf.ticker,
          c.name,
          mf."finalScore",
          mf."finalLabel",
          mf.confidence,
          sq.price,
          sq.change,
          sq."changePct",
          sq."marketCap"
        FROM "MultiFactorScore" mf
        JOIN "Company" c ON c.ticker = mf.ticker
        LEFT JOIN LATERAL (
          SELECT price, change, "changePct", "marketCap"
          FROM "StockQuote"
          WHERE ticker = mf.ticker
          ORDER BY "fetchedAt" DESC
          LIMIT 1
        ) sq ON true
        WHERE mf."finalLabel" IN ('STRONG_BUY', 'BUY')
        ORDER BY mf.ticker, mf."computedAt" DESC
        `
      )

      if (scores.length === 0) {
        this.logger.debug('Analyst picks query returned no results')
      }

      return scores
        .sort((a, b) => b.finalScore - a.finalScore)
        .slice(0, limit)
        .map(r => ({
          ticker: r.ticker, name: r.name, price: r.price ?? 0, change: r.change ?? 0, changePct: r.changePct ?? 0,
          score: r.finalScore, label: r.finalLabel, marketCap: r.marketCap,
          extra: { confidence: ((r.confidence ?? 0) * 100).toFixed(0) + '%' },
        }))
    } catch (err) {
      this.logger.error(`Analyst picks query failed: ${err.message}`)
      return []
    }
  }

  async getHighDividend(limit = 10): Promise<ScreenerRow[]> {
    // TASK 3: Use PEG ratio instead of hardcoded P/E < 20
    // PEG (Price/Earnings to Growth) = P/E / EPS Growth Rate (%)
    // Standard: PEG < 2.0 = fair value, < 1.0 = undervalued
    // This is more robust than arbitrary P/E cutoffs as it accounts for growth
    
    try {
      const rows = await this.prisma.$queryRawUnsafe<
        Array<{
          ticker:      string
          name:        string
          price:       number
          change:      number
          changePct:   number
          marketCap:   number | null
          peRatio:     number | null
          epsGrowthYoy: number | null
        }>
      >(
        `
        SELECT DISTINCT ON (sq.ticker)
          sq.ticker,
          c.name,
          sq.price,
          sq.change,
          sq."changePct",
          sq."marketCap",
          fd."peRatio",
          fd."epsGrowthYoy"
        FROM "StockQuote" sq
        JOIN "Company" c ON c.ticker = sq.ticker
        LEFT JOIN "FundamentalData" fd ON fd.ticker = sq.ticker
        WHERE c."isActive" = true
          AND fd."peRatio" IS NOT NULL
          AND fd."peRatio" > 0
          AND fd."epsGrowthYoy" IS NOT NULL
          AND fd."epsGrowthYoy" > 0
        ORDER BY sq.ticker, sq."fetchedAt" DESC
        `
      )

      // Calculate PEG ratio and filter for fair value
      const withPeg = rows
        .map(r => {
          const pe = Number(r.peRatio ?? 0)
          const growth = Number(r.epsGrowthYoy ?? 0)
          
          // Handle both formats: decimal (0.05 = 5%) or percentage (5 = 5%)
          const growthPercent = growth > 1 ? growth : growth * 100
          const peg = growthPercent > 0 ? pe / growthPercent : 999  // Cap at 999 if no growth
          
          return { ...r, peg }
        })
        .filter(r => r.peg < 2.0)  // Fair value threshold
        .sort((a, b) => a.peg - b.peg)
        .slice(0, limit)

      if (withPeg.length === 0) {
        this.logger.debug('PEG screening returned no results (all PEG >= 2.0)')
      }

      return withPeg.map(r => ({
        ticker: r.ticker, 
        name: r.name, 
        price: r.price, 
        change: r.change, 
        changePct: r.changePct,
        marketCap: r.marketCap,
        extra: {
          peRatio: r.peRatio?.toFixed(1) ?? 'N/A',
          pegRatio: r.peg.toFixed(2),
          epsGrowth: r.epsGrowthYoy != null 
            ? (r.epsGrowthYoy > 1 ? r.epsGrowthYoy : r.epsGrowthYoy * 100).toFixed(1) + '%' 
            : 'N/A'
        },
      }))
    } catch (err) {
      this.logger.error(`PEG screening query failed: ${err.message}`)
      return []
    }
  }

  async getUpcomingEarnings(limit = 10): Promise<ScreenerRow[]> {
    // Primary: FMP earnings calendar (next 14 days)
    if (this.fmpService.isConfigured()) {
      try {
        const now = new Date()
        const future = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
        const from = now.toISOString().split('T')[0]
        const to = future.toISOString().split('T')[0]
        const fmpData = await this.fmpService.getEarningsCalendar(from, to)
        if (fmpData.length > 0) {
          return fmpData.slice(0, limit).map((r: any) => ({
            ticker: r.symbol ?? '',
            name: r.symbol ?? '',
            price: 0,
            change: 0,
            changePct: 0,
            extra: {
              earningsDate: r.date ?? '',
              estimatedEps: r.epsEstimated ?? null,
              fiscalDateEnding: r.fiscalDateEnding ?? '',
            },
          }))
        }
      } catch (err) {
        this.logger.warn(`FMP earnings calendar failed: ${err.message}, falling back to DB`)
      }
    }

    // Fallback: local DB
    try {
      const rows = await this.prisma.$queryRawUnsafe<
        Array<{ ticker: string; name: string; earningsDate: Date; eps: number | null; price: number; change: number; changePct: number }>
      >(
        `
        SELECT DISTINCT ON (ec.ticker)
          ec.ticker,
          c.name,
          ec."earningsDate",
          ec."estimatedEps" as eps,
          COALESCE(sq.price, 0) as price,
          COALESCE(sq.change, 0) as change,
          COALESCE(sq."changePct", 0) as "changePct"
        FROM "EarningsCalendar" ec
        JOIN "Company" c ON c.ticker = ec.ticker
        LEFT JOIN LATERAL (
          SELECT price, change, "changePct" FROM "StockQuote" WHERE ticker = ec.ticker ORDER BY "fetchedAt" DESC LIMIT 1
        ) sq ON true
        WHERE ec."earningsDate" >= NOW()
          AND ec."earningsDate" <= NOW() + INTERVAL '14 days'
        ORDER BY ec.ticker, ec."earningsDate" ASC
        LIMIT ${limit}
        `
      )

      if (rows.length === 0) {
        this.logger.debug('Earnings calendar query returned no results')
      }

      return rows.map(r => ({
        ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
        extra: { earningsDate: new Date(r.earningsDate).toISOString().split('T')[0], estimatedEps: r.eps },
      }))
    } catch (err) {
      // EarningsCalendar table may not exist — fall back gracefully
      this.logger.warn(`Earnings calendar fallback failed: ${err.message}`)
      return []
    }
  }

  async getHighIV(limit = 10): Promise<ScreenerRow[]> {
    // TASK 1: Validate IV format and return as number (0-100 scale), not string
    try {
      const rows = await this.prisma.$queryRawUnsafe<
        Array<{ ticker: string; name: string; impliedVolatility: number; price: number; change: number; changePct: number }>
      >(
        `
        SELECT DISTINCT ON (of2.ticker)
          of2.ticker,
          c.name,
          of2."impliedVolatility",
          COALESCE(sq.price, 0) as price,
          COALESCE(sq.change, 0) as change,
          COALESCE(sq."changePct", 0) as "changePct"
        FROM "OptionsFlow" of2
        JOIN "Company" c ON c.ticker = of2.ticker
        LEFT JOIN LATERAL (
          SELECT price, change, "changePct" FROM "StockQuote" WHERE ticker = of2.ticker ORDER BY "fetchedAt" DESC LIMIT 1
        ) sq ON true
        WHERE of2."impliedVolatility" IS NOT NULL
        ORDER BY of2.ticker, of2."fetchedAt" DESC
        `
      )

      if (rows.length === 0) {
        this.logger.debug('High IV query returned no results')
        return []
      }

      return rows
        .sort((a, b) => (b.impliedVolatility ?? 0) - (a.impliedVolatility ?? 0))
        .slice(0, limit)
        .map(r => {
          const iv = Number(r.impliedVolatility ?? 0)
          
          // Validate IV is in expected 0-1 range
          if (iv < 0 || iv > 1) {
            this.logger.warn(
              `Unexpected IV value for ${r.ticker}: ${iv} (expected 0-1 range). Database may need recalibration.`
            )
          }
          
          return {
            ticker: r.ticker, 
            name: r.name, 
            price: r.price, 
            change: r.change, 
            changePct: r.changePct,
            extra: { 
              iv: Math.round(iv * 100 * 10) / 10  // Return as number: 25.3 not "25.3%"
            },
          }
        })
    } catch (err) {
      this.logger.error(`High IV query failed: ${err.message}`)
      return []
    }
  }

  async getHighOptionsVolume(limit = 10): Promise<ScreenerRow[]> {
    // TASK 2: Return optionsVolume as number, not locale-formatted string
    try {
      const rows = await this.prisma.$queryRawUnsafe<
        Array<{ ticker: string; name: string; totalVolume: number; price: number; change: number; changePct: number }>
      >(
        `
        SELECT
          of2.ticker,
          c.name,
          SUM(of2.volume) as "totalVolume",
          MAX(sq.price) as price,
          MAX(sq.change) as change,
          MAX(sq."changePct") as "changePct"
        FROM "OptionsFlow" of2
        JOIN "Company" c ON c.ticker = of2.ticker
        LEFT JOIN LATERAL (
          SELECT price, change, "changePct" FROM "StockQuote" WHERE ticker = of2.ticker ORDER BY "fetchedAt" DESC LIMIT 1
        ) sq ON true
        WHERE of2."fetchedAt" >= NOW() - INTERVAL '1 day'
        GROUP BY of2.ticker, c.name
        ORDER BY "totalVolume" DESC
        LIMIT ${limit}
        `
      )

      if (rows.length === 0) {
        this.logger.debug('Options volume query returned no results')
      }

      return rows.map(r => ({
        ticker: r.ticker, 
        name: r.name, 
        price: r.price ?? 0, 
        change: r.change ?? 0, 
        changePct: r.changePct ?? 0,
        extra: { 
          optionsVolume: Number(r.totalVolume) ?? 0  // Return as number, not string
        },
      }))
    } catch (err) {
      this.logger.error(`Options volume query failed: ${err.message}`)
      return []
    }
  }
}
