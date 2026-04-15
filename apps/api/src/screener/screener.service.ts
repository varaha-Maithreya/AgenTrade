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

@Injectable()
export class ScreenerService {
  private readonly logger = new Logger(ScreenerService.name)

  constructor(
    private prisma: PrismaService,
    private fmpService: FmpService,
  ) {}

  // ── Latest quote per ticker (distinct on ticker, most recent first) ──
  private async latestQuotes(limit: number, orderBy: 'asc' | 'desc', orderField: 'changePct' | 'volume' | 'price') {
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
  }

  async getGainers(limit = 10): Promise<ScreenerRow[]> {
    // Primary: FMP live data
    try {
      if (this.fmpService.isConfigured()) {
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
      }
    } catch (err) {
      this.logger.warn(`FMP gainers failed, falling back to DB: ${err}`)
    }

    // Fallback: local DB
    const rows = await this.latestQuotes(limit, 'desc', 'changePct')
    return rows
      .filter(r => r.changePct != null && r.changePct > 0)
      .map(r => ({ ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct, volume: r.volume, marketCap: r.marketCap }))
  }

  async getLosers(limit = 10): Promise<ScreenerRow[]> {
    // Primary: FMP live data
    try {
      if (this.fmpService.isConfigured()) {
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
      }
    } catch (err) {
      this.logger.warn(`FMP losers failed, falling back to DB: ${err}`)
    }

    // Fallback: local DB
    const rows = await this.latestQuotes(limit, 'asc', 'changePct')
    return rows
      .filter(r => r.changePct != null && r.changePct < 0)
      .map(r => ({ ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct, volume: r.volume, marketCap: r.marketCap }))
  }

  async getHighVolume(limit = 10): Promise<ScreenerRow[]> {
    const rows = await this.latestQuotes(100, 'desc', 'volume')
    // Volume ratio = volume / avgVolume. Sort by this.
    const withRatio = rows
      .filter(r => r.volume != null && r.avgVolume != null && r.avgVolume > 0)
      .map(r => ({ ...r, volRatio: (r.volume ?? 0) / (r.avgVolume ?? 1) }))
      .sort((a, b) => b.volRatio - a.volRatio)
      .slice(0, limit)

    return withRatio.map(r => ({
      ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
      volume: r.volume, marketCap: r.marketCap,
      extra: { volumeRatio: r.volRatio.toFixed(2) },
    }))
  }

  async get52wHighs(limit = 10): Promise<ScreenerRow[]> {
    const rows = await this.latestQuotes(200, 'desc', 'price')
    return rows
      .filter(r => r.week52High != null && r.week52High > 0 && r.price >= r.week52High * 0.97)
      .slice(0, limit)
      .map(r => ({
        ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
        week52High: r.week52High, week52Low: r.week52Low,
        extra: { pctFrom52High: (((r.price / (r.week52High ?? r.price)) - 1) * 100).toFixed(2) },
      }))
  }

  async get52wLows(limit = 10): Promise<ScreenerRow[]> {
    const rows = await this.latestQuotes(200, 'asc', 'price')
    return rows
      .filter(r => r.week52Low != null && r.week52Low > 0 && r.price <= r.week52Low * 1.03)
      .slice(0, limit)
      .map(r => ({
        ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
        week52High: r.week52High, week52Low: r.week52Low,
        extra: { pctFrom52Low: (((r.price / (r.week52Low ?? r.price)) - 1) * 100).toFixed(2) },
      }))
  }

  async getAnalystPicks(limit = 10): Promise<ScreenerRow[]> {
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

    return scores
      .sort((a, b) => b.finalScore - a.finalScore)
      .slice(0, limit)
      .map(r => ({
        ticker: r.ticker, name: r.name, price: r.price ?? 0, change: r.change ?? 0, changePct: r.changePct ?? 0,
        score: r.finalScore, label: r.finalLabel, marketCap: r.marketCap,
        extra: { confidence: ((r.confidence ?? 0) * 100).toFixed(0) + '%' },
      }))
  }

  async getHighDividend(limit = 10): Promise<ScreenerRow[]> {
    // FundamentalData doesn't have dividend yield — use StockQuote + join info we have
    // Return stocks with low PE and positive eps growth as proxy for income stocks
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
        AND fd."peRatio" < 20
      ORDER BY sq.ticker, sq."fetchedAt" DESC
      `
    )

    return rows
      .sort((a, b) => (a.peRatio ?? 99) - (b.peRatio ?? 99))
      .slice(0, limit)
      .map(r => ({
        ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
        marketCap: r.marketCap,
        extra: { peRatio: r.peRatio?.toFixed(1) ?? 'N/A', epsGrowth: r.epsGrowthYoy != null ? (r.epsGrowthYoy * 100).toFixed(1) + '%' : 'N/A' },
      }))
  }

  async getUpcomingEarnings(limit = 10): Promise<ScreenerRow[]> {
    // Primary: FMP earnings calendar (next 14 days)
    try {
      if (this.fmpService.isConfigured()) {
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
      }
    } catch (err) {
      this.logger.warn(`FMP earnings calendar failed, falling back to DB: ${err}`)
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
      return rows.map(r => ({
        ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
        extra: { earningsDate: new Date(r.earningsDate).toISOString().split('T')[0], estimatedEps: r.eps },
      }))
    } catch {
      // EarningsCalendar table may not exist — fall back to analyst picks
      return []
    }
  }

  async getHighIV(limit = 10): Promise<ScreenerRow[]> {
    // Try OptionsFlow table for IV data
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
      return rows
        .sort((a, b) => (b.impliedVolatility ?? 0) - (a.impliedVolatility ?? 0))
        .slice(0, limit)
        .map(r => ({
          ticker: r.ticker, name: r.name, price: r.price, change: r.change, changePct: r.changePct,
          extra: { iv: (r.impliedVolatility * 100).toFixed(1) + '%' },
        }))
    } catch {
      return []
    }
  }

  async getHighOptionsVolume(limit = 10): Promise<ScreenerRow[]> {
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
      return rows.map(r => ({
        ticker: r.ticker, name: r.name, price: r.price ?? 0, change: r.change ?? 0, changePct: r.changePct ?? 0,
        extra: { optionsVolume: Number(r.totalVolume)?.toLocaleString() ?? '0' },
      }))
    } catch {
      return []
    }
  }
}
