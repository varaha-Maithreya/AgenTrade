import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { FmpService } from '../fmp/fmp.service'
import { YahooService } from '../yahoo/yahoo.service'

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

// Shared mapper for FMP mover endpoints (gainers/losers/most-active)
function mapMover(r: any): ScreenerRow {
  return {
    ticker: String(r.symbol ?? r.ticker ?? '').toUpperCase(),
    name: r.name ?? r.companyName ?? '',
    price: Number(r.price ?? 0),
    change: Number(r.change ?? 0),
    changePct: Number(r.changesPercentage ?? r.changePercentage ?? r.changePct ?? 0),
    volume: r.volume != null ? Number(r.volume) : null,
    marketCap: r.marketCap != null ? Number(r.marketCap) : null,
  }
}

// Shared mapper for FMP company-screener results
function mapScreener(r: any, extra?: Record<string, unknown>): ScreenerRow {
  return {
    ticker: String(r.symbol ?? '').toUpperCase(),
    name: r.companyName ?? r.name ?? '',
    price: Number(r.price ?? 0),
    change: 0,
    changePct: 0,
    volume: r.volume != null ? Number(r.volume) : null,
    marketCap: r.marketCap != null ? Number(r.marketCap) : null,
    extra,
  }
}

@Injectable()
export class ScreenerService {
  private readonly logger = new Logger(ScreenerService.name)
  private readonly defaultTickerUniverse = [
    'AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'GOOGL', 'TSLA', 'AMD', 'NFLX', 'AVGO',
    'JPM', 'BAC', 'WFC', 'GS', 'XOM', 'CVX', 'UNH', 'LLY', 'JNJ', 'PFE',
    'WMT', 'COST', 'HD', 'NKE', 'MCD', 'KO', 'PEP', 'ORCL', 'ADBE', 'CRM',
    'INTC', 'QCOM', 'MU', 'CSCO', 'T', 'VZ', 'DIS', 'UBER', 'ABNB', 'PYPL',
  ]

  constructor(
    private readonly prisma: PrismaService,
    private readonly fmpService: FmpService,
    private readonly yahooService: YahooService,
  ) {}

  // ── DB fallback helpers ─────────────────────────────────────────────────
  // Used when FMP endpoints return empty (weekends, market closed, plan limits).

  private async dbFallbackGainers(limit: number): Promise<ScreenerRow[]> {
    const rows = await this.prisma.stockQuote.findMany({
      where: { fetchedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }, changePct: { gt: 0 } },
      orderBy: { changePct: 'desc' },
      take: limit * 3,
      distinct: ['ticker'],
      include: { company: { select: { name: true } } },
    })
    return rows.slice(0, limit).map(r => ({
      ticker: r.ticker, name: r.company.name, price: r.price,
      change: r.change ?? 0, changePct: r.changePct ?? 0,
      volume: r.volume ?? null, marketCap: r.marketCap ?? null,
    }))
  }

  private async dbFallbackLosers(limit: number): Promise<ScreenerRow[]> {
    const rows = await this.prisma.stockQuote.findMany({
      where: { fetchedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }, changePct: { lt: 0 } },
      orderBy: { changePct: 'asc' },
      take: limit * 3,
      distinct: ['ticker'],
      include: { company: { select: { name: true } } },
    })
    return rows.slice(0, limit).map(r => ({
      ticker: r.ticker, name: r.company.name, price: r.price,
      change: r.change ?? 0, changePct: r.changePct ?? 0,
      volume: r.volume ?? null, marketCap: r.marketCap ?? null,
    }))
  }

  private async dbFallbackVolume(limit: number): Promise<ScreenerRow[]> {
    const rows = await this.prisma.stockQuote.findMany({
      where: { fetchedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }, volume: { gt: 0 } },
      orderBy: { volume: 'desc' },
      take: limit * 3,
      distinct: ['ticker'],
      include: { company: { select: { name: true } } },
    })
    return rows.slice(0, limit).map(r => ({
      ticker: r.ticker, name: r.company.name, price: r.price,
      change: r.change ?? 0, changePct: r.changePct ?? 0,
      volume: r.volume ?? null, marketCap: r.marketCap ?? null,
      extra: { volumeRatio: r.volume != null ? Number(r.volume).toLocaleString() : '' },
    }))
  }

  /** Recent DB tickers for use as Yahoo extended-hours candidate universe */
  private async dbTickerUniverse(limit = 60): Promise<string[]> {
    const rows = await this.prisma.stockQuote.findMany({
      where: { fetchedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
      orderBy: { fetchedAt: 'desc' },
      take: limit * 3,
      distinct: ['ticker'],
      select: { ticker: true },
    })
    return rows.slice(0, limit).map(r => r.ticker)
  }

  private async fallbackTickerUniverse(limit = 60): Promise<string[]> {
    const dbTickers = await this.dbTickerUniverse(limit)
    if (dbTickers.length >= Math.max(10, Math.floor(limit / 2))) {
      return dbTickers.slice(0, limit)
    }

    const merged = [...new Set([...dbTickers, ...this.defaultTickerUniverse])]
    return merged.slice(0, limit)
  }

  private async yahooFallbackRows(limit = 10): Promise<ScreenerRow[]> {
    const tickers = await this.fallbackTickerUniverse(Math.max(limit * 4, 40))
    const snapshots = await this.yahooService.getQuoteSnapshots(tickers)
    return snapshots.map(s => ({
      ticker: s.ticker,
      name: s.name,
      price: s.price,
      change: s.change,
      changePct: s.changePct,
      volume: s.volume,
      marketCap: s.marketCap,
    }))
  }

  async getGainers(limit = 10): Promise<ScreenerRow[]> {
    try {
      const data = await this.fmpService.getGainers()
      if (data.length > 0) return data.slice(0, limit).map(mapMover)
    } catch (err) {
      this.logger.error(`Gainers FMP failed: ${err.message}`)
    }

    try {
      const yahooRows = await this.yahooFallbackRows(limit)
      if (yahooRows.length > 0) {
        return yahooRows
          .sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0))
          .slice(0, limit)
      }
    } catch (err) {
      this.logger.warn(`Gainers Yahoo fallback failed: ${err.message}`)
    }

    return this.dbFallbackGainers(limit)
  }

  async getLosers(limit = 10): Promise<ScreenerRow[]> {
    try {
      const data = await this.fmpService.getLosers()
      if (data.length > 0) return data.slice(0, limit).map(mapMover)
    } catch (err) {
      this.logger.error(`Losers FMP failed: ${err.message}`)
    }

    try {
      const yahooRows = await this.yahooFallbackRows(limit)
      if (yahooRows.length > 0) {
        return yahooRows
          .sort((a, b) => (a.changePct ?? 0) - (b.changePct ?? 0))
          .slice(0, limit)
      }
    } catch (err) {
      this.logger.warn(`Losers Yahoo fallback failed: ${err.message}`)
    }

    return this.dbFallbackLosers(limit)
  }

  async getHighestVolatility(limit = 10, universe: VolatilityUniverse = 'combined'): Promise<ScreenerRow[]> {
    const clampedLimit = Math.max(1, Math.min(limit || 10, 100))
    try {
      const [actives, gainers, losers] = await Promise.all([
        this.fmpService.getMostActive().catch(() => []),
        this.fmpService.getGainers().catch(() => []),
        this.fmpService.getLosers().catch(() => []),
      ])

      const source =
        universe === 'most-active'    ? actives :
        universe === 'gainers-losers' ? [...gainers, ...losers] :
                                        [...actives, ...gainers, ...losers]

      const dedup = new Map<string, ScreenerRow>()
      for (const row of source) {
        const ticker = String(row?.symbol ?? row?.ticker ?? '').toUpperCase()
        if (!ticker) continue
        const changePct = Number(row?.changesPercentage ?? row?.changePercentage ?? row?.changePct ?? 0)
        const existing = dedup.get(ticker)
        const normalized: ScreenerRow = {
          ...mapMover(row),
          extra: { absChangePct: Math.abs(changePct).toFixed(2) },
        }
        if (!existing || Math.abs(changePct) > Math.abs(existing.changePct ?? 0)) {
          dedup.set(ticker, normalized)
        }
      }

      return [...dedup.values()]
        .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))
        .slice(0, clampedLimit)
    } catch (err) {
      this.logger.error(`Highest volatility failed: ${err.message}`)
      return []
    }
  }

  async getHighVolume(limit = 10): Promise<ScreenerRow[]> {
    try {
      const data = await this.fmpService.getMostActive()
      if (data.length > 0) return data.slice(0, limit).map(mapMover)
    } catch (err) {
      this.logger.error(`High volume FMP failed: ${err.message}`)
    }

    try {
      const yahooRows = await this.yahooFallbackRows(limit)
      if (yahooRows.length > 0) {
        return yahooRows
          .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
          .slice(0, limit)
          .map(r => ({
            ...r,
            extra: { volumeRatio: r.volume != null ? Number(r.volume).toLocaleString() : '' },
          }))
      }
    } catch (err) {
      this.logger.warn(`High volume Yahoo fallback failed: ${err.message}`)
    }

    return this.dbFallbackVolume(limit)
  }

  async get52wHighs(limit = 10): Promise<ScreenerRow[]> {
    try {
      const [gainers, actives] = await Promise.all([
        this.fmpService.getGainers().catch(() => []),
        this.fmpService.getMostActive().catch(() => []),
      ])
      const fmpTickers = [...new Set(
        [...gainers, ...actives]
          .map((r: any) => String(r.symbol ?? r.ticker ?? '').toUpperCase())
          .filter(Boolean)
      )]
      // If FMP is empty (weekend), fall back to DB tickers
      const tickers = fmpTickers.length >= 3 ? fmpTickers : await this.dbTickerUniverse(50)
      if (tickers.length === 0) return []

      const results: ScreenerRow[] = []

      try {
        const quotesMap = await this.fmpService.getFullQuotesMap(tickers)
        if (quotesMap.size > 0) {
          for (const [ticker, q] of quotesMap) {
            const price = Number(q.price ?? 0)
            const yearHigh = Number(q.yearHigh ?? 0)
            if (yearHigh > 0 && price >= yearHigh * 0.97) {
              results.push({
                ticker,
                name: q.name ?? ticker,
                price,
                change: Number(q.change ?? 0),
                changePct: Number(q.changePercentage ?? 0),
                week52High: yearHigh,
                week52Low: Number(q.yearLow ?? 0) || null,
                volume: q.volume != null ? Number(q.volume) : null,
                marketCap: q.marketCap != null ? Number(q.marketCap) : null,
                extra: { pctFrom52High: (((price / yearHigh) - 1) * 100).toFixed(2) },
              })
            }
          }
        }
      } catch (err) {
        this.logger.warn(`52w-highs FMP enrichment failed: ${err.message}`)
      }

      // If FMP failed or returned nothing, try DB fallback
      if (results.length === 0) {
        const dbQuotes = await this.prisma.stockQuote.findMany({
          where: {
            fetchedAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
            week52High: { gt: 0 },
          },
          orderBy: { fetchedAt: 'desc' },
          take: 100,
          distinct: ['ticker'],
          include: { company: { select: { name: true } } },
        })

        for (const q of dbQuotes) {
          if (q.price >= (q.week52High ?? 0) * 0.97) {
            results.push({
              ticker: q.ticker,
              name: q.company.name,
              price: q.price,
              change: q.change ?? 0,
              changePct: q.changePct ?? 0,
              week52High: q.week52High,
              week52Low: q.week52Low,
              volume: q.volume,
              marketCap: q.marketCap,
              extra: { pctFrom52High: (((q.price / (q.week52High ?? 1)) - 1) * 100).toFixed(2) },
            })
          }
        }
      }

      return results.sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0)).slice(0, limit)
    } catch (err) {
      this.logger.error(`52-week highs failed: ${err.message}`)
      return []
    }
  }

  async get52wLows(limit = 10): Promise<ScreenerRow[]> {
    try {
      const [losers, actives] = await Promise.all([
        this.fmpService.getLosers().catch(() => []),
        this.fmpService.getMostActive().catch(() => []),
      ])
      const fmpTickers = [...new Set(
        [...losers, ...actives]
          .map((r: any) => String(r.symbol ?? r.ticker ?? '').toUpperCase())
          .filter(Boolean)
      )]
      // If FMP is empty (weekend), fall back to DB tickers
      const tickers = fmpTickers.length >= 3 ? fmpTickers : await this.dbTickerUniverse(50)
      if (tickers.length === 0) return []

      const results: ScreenerRow[] = []

      try {
        const quotesMap = await this.fmpService.getFullQuotesMap(tickers)
        if (quotesMap.size > 0) {
          for (const [ticker, q] of quotesMap) {
            const price = Number(q.price ?? 0)
            const yearLow = Number(q.yearLow ?? 0)
            if (yearLow > 0 && price <= yearLow * 1.03) {
              results.push({
                ticker,
                name: q.name ?? ticker,
                price,
                change: Number(q.change ?? 0),
                changePct: Number(q.changePercentage ?? 0),
                week52High: Number(q.yearHigh ?? 0) || null,
                week52Low: yearLow,
                volume: q.volume != null ? Number(q.volume) : null,
                marketCap: q.marketCap != null ? Number(q.marketCap) : null,
                extra: { pctFrom52Low: (((price / yearLow) - 1) * 100).toFixed(2) },
              })
            }
          }
        }
      } catch (err) {
        this.logger.warn(`52w-lows FMP enrichment failed: ${err.message}`)
      }

      // DB Fallback
      if (results.length === 0) {
        const dbQuotes = await this.prisma.stockQuote.findMany({
          where: {
            fetchedAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
            week52Low: { gt: 0 },
          },
          orderBy: { fetchedAt: 'desc' },
          take: 100,
          distinct: ['ticker'],
          include: { company: { select: { name: true } } },
        })

        for (const q of dbQuotes) {
          if (q.price <= (q.week52Low ?? 0) * 1.03) {
            results.push({
              ticker: q.ticker,
              name: q.company.name,
              price: q.price,
              change: q.change ?? 0,
              changePct: q.changePct ?? 0,
              week52High: q.week52High,
              week52Low: q.week52Low,
              volume: q.volume,
              marketCap: q.marketCap,
              extra: { pctFrom52Low: (((q.price / (q.week52Low ?? 1)) - 1) * 100).toFixed(2) },
            })
          }
        }
      }

      return results.sort((a, b) => (a.changePct ?? 0) - (b.changePct ?? 0)).slice(0, limit)
    } catch (err) {
      this.logger.error(`52-week lows failed: ${err.message}`)
      return []
    }
  }

  // Analyst picks � our own multi-factor scores. DB is the correct source here.
  async getAnalystPicks(limit = 10): Promise<ScreenerRow[]> {
    try {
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
    } catch (err) {
      this.logger.error(`Analyst picks failed: ${err.message}`)
      return []
    }
  }

  async getHighDividend(limit = 10): Promise<ScreenerRow[]> {
    try {
      const data = await this.fmpService.getCompanyScreener({
        country: 'US',
        exchange: 'NASDAQ,NYSE',
        marketCapMoreThan: 2_000_000_000,
        dividendMoreThan: 0.1,
        isEtf: false,
        limit: limit * 3,
      })
      return data
        .filter((r: any) => !r.isEtf && !r.isFund)
        .sort((a: any, b: any) => Number(b.lastAnnualDividend ?? 0) - Number(a.lastAnnualDividend ?? 0))
        .slice(0, limit)
        .map((r: any) => mapScreener(r, {
          dividend: Number(r.lastAnnualDividend ?? 0).toFixed(2),
          sector: r.sector ?? '',
          beta: r.beta != null ? Number(r.beta).toFixed(2) : null,
        }))
    } catch (err) {
      this.logger.error(`Dividend screener failed: ${err.message}`)
      return []
    }
  }

  async getUpcomingEarnings(limit = 10): Promise<ScreenerRow[]> {
    try {
      const now = new Date()
      const future = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
      const from = now.toISOString().split('T')[0]
      const to = future.toISOString().split('T')[0]
      const data = await this.fmpService.getEarningsCalendar(from, to)
      return data.slice(0, limit).map((r: any) => ({
        ticker: r.symbol ?? '',
        name: r.symbol ?? '',
        price: 0,
        change: 0,
        changePct: 0,
        extra: {
          earningsDate: r.date ?? '',
          estimatedEps: r.epsEstimated ?? null,
        },
      }))
    } catch (err) {
      this.logger.error(`Earnings calendar failed: ${err.message}`)
      return []
    }
  }

  async getHighIV(limit = 10): Promise<ScreenerRow[]> {
    try {
      const data = await this.fmpService.getCompanyScreener({
        country: 'US',
        exchange: 'NASDAQ,NYSE',
        marketCapMoreThan: 500_000_000,
        betaMoreThan: 1.5,
        isEtf: false,
        limit: limit * 3,
      })
      return data
        .filter((r: any) => !r.isEtf && !r.isFund)
        .sort((a: any, b: any) => Number(b.beta ?? 0) - Number(a.beta ?? 0))
        .slice(0, limit)
        .map((r: any) => mapScreener(r, {
          beta: Number(r.beta ?? 0).toFixed(2),
          sector: r.sector ?? '',
        }))
    } catch (err) {
      this.logger.error(`High beta screener failed: ${err.message}`)
      return []
    }
  }

  async getHighOptionsVolume(limit = 10): Promise<ScreenerRow[]> {
    try {
      const data = await this.fmpService.getCompanyScreener({
        country: 'US',
        exchange: 'NASDAQ,NYSE',
        marketCapMoreThan: 10_000_000_000,
        dividendMoreThan: 0.5,
        isEtf: false,
        limit: limit * 3,
      })
      return data
        .filter((r: any) => !r.isEtf && !r.isFund)
        .sort((a: any, b: any) => Number(b.lastAnnualDividend ?? 0) - Number(a.lastAnnualDividend ?? 0))
        .slice(0, limit)
        .map((r: any) => mapScreener(r, {
          dividend: Number(r.lastAnnualDividend ?? 0).toFixed(2),
          sector: r.sector ?? '',
        }))
    } catch (err) {
      this.logger.error(`Top dividend screener failed: ${err.message}`)
      return []
    }
  }

  // ── Pre-market movers ────────────────────────────────────────────────────
  // Gets the FMP mover universe then enriches each ticker with Yahoo pre-market price.
  // Falls back to DB ticker universe when FMP returns empty (weekends/market closed).
  async getPreMarketMovers(limit = 10): Promise<ScreenerRow[]> {
    try {
      const [gainers, losers, actives] = await Promise.all([
        this.fmpService.getGainers().catch(() => []),
        this.fmpService.getLosers().catch(() => []),
        this.fmpService.getMostActive().catch(() => []),
      ])
      const candidates = [...gainers, ...losers, ...actives]
      const fmpTickers = [...new Set(
        candidates.map((r: any) => String(r.symbol ?? r.ticker ?? '').toUpperCase()).filter(Boolean)
      )]
      // Fall back to DB universe when FMP is empty (weekends)
      const tickers = fmpTickers.length >= 3 ? fmpTickers : await this.dbTickerUniverse(60)
      if (tickers.length === 0) return []

      const extMap = await this.yahooService.getExtendedHoursQuotes(tickers)
      const fmpMap = new Map<string, any>()
      for (const r of candidates) {
        const t = String(r.symbol ?? r.ticker ?? '').toUpperCase()
        if (t && !fmpMap.has(t)) fmpMap.set(t, r)
      }

      const results: ScreenerRow[] = []
      for (const [ticker, ext] of extMap) {
        if (ext.preMarketPrice == null) continue
        const fmp = fmpMap.get(ticker) ?? {}
        results.push({
          ticker,
          name: fmp.name ?? fmp.companyName ?? ticker,
          price: ext.regularMarketPrice,
          change: ext.preMarketChange ?? 0,
          changePct: ext.preMarketChangePct ?? 0,
          volume: fmp.volume != null ? Number(fmp.volume) : null,
          marketCap: fmp.marketCap != null ? Number(fmp.marketCap) : null,
          extra: {
            preMarketPrice: ext.preMarketPrice.toFixed(2),
            preMarketChange: (ext.preMarketChange ?? 0).toFixed(2),
            preMarketChangePct: (ext.preMarketChangePct ?? 0).toFixed(2),
            marketState: ext.marketState ?? 'PRE',
          },
        })
      }

      return results
        .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))
        .slice(0, limit)
    } catch (err) {
      this.logger.error(`Pre-market movers failed: ${err.message}`)
      return []
    }
  }

  // ── After-hours movers ───────────────────────────────────────────────────
  // Gets the FMP mover universe then enriches each ticker with Yahoo post-market price.
  // Falls back to DB ticker universe when FMP returns empty (weekends/market closed).
  async getAfterHoursMovers(limit = 10): Promise<ScreenerRow[]> {
    try {
      const [gainers, losers, actives] = await Promise.all([
        this.fmpService.getGainers().catch(() => []),
        this.fmpService.getLosers().catch(() => []),
        this.fmpService.getMostActive().catch(() => []),
      ])
      const candidates = [...gainers, ...losers, ...actives]
      const fmpTickers = [...new Set(
        candidates.map((r: any) => String(r.symbol ?? r.ticker ?? '').toUpperCase()).filter(Boolean)
      )]
      // Fall back to DB universe when FMP is empty (weekends)
      const tickers = fmpTickers.length >= 3 ? fmpTickers : await this.dbTickerUniverse(60)
      if (tickers.length === 0) return []

      const extMap = await this.yahooService.getExtendedHoursQuotes(tickers)
      const fmpMap = new Map<string, any>()
      for (const r of candidates) {
        const t = String(r.symbol ?? r.ticker ?? '').toUpperCase()
        if (t && !fmpMap.has(t)) fmpMap.set(t, r)
      }

      const results: ScreenerRow[] = []
      for (const [ticker, ext] of extMap) {
        if (ext.postMarketPrice == null) continue
        const fmp = fmpMap.get(ticker) ?? {}
        results.push({
          ticker,
          name: fmp.name ?? fmp.companyName ?? ticker,
          price: ext.regularMarketPrice,
          change: ext.postMarketChange ?? 0,
          changePct: ext.postMarketChangePct ?? 0,
          volume: fmp.volume != null ? Number(fmp.volume) : null,
          marketCap: fmp.marketCap != null ? Number(fmp.marketCap) : null,
          extra: {
            postMarketPrice: ext.postMarketPrice.toFixed(2),
            postMarketChange: (ext.postMarketChange ?? 0).toFixed(2),
            postMarketChangePct: (ext.postMarketChangePct ?? 0).toFixed(2),
            marketState: ext.marketState ?? 'POST',
          },
        })
      }

      return results
        .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))
        .slice(0, limit)
    } catch (err) {
      this.logger.error(`After-hours movers failed: ${err.message}`)
      return []
    }
  }

  // ── Most active pre-market (sorted by session volume) ───────────────────
  async getMostActivePreMarket(limit = 10): Promise<ScreenerRow[]> {
    try {
      const [gainers, losers, actives] = await Promise.all([
        this.fmpService.getGainers().catch(() => []),
        this.fmpService.getLosers().catch(() => []),
        this.fmpService.getMostActive().catch(() => []),
      ])
      const candidates = [...gainers, ...losers, ...actives]
      const fmpTickers = [...new Set(
        candidates.map((r: any) => String(r.symbol ?? r.ticker ?? '').toUpperCase()).filter(Boolean)
      )]
      const tickers = fmpTickers.length >= 3 ? fmpTickers : await this.dbTickerUniverse(60)
      if (tickers.length === 0) return []

      const extMap = await this.yahooService.getExtendedHoursQuotes(tickers)
      const fmpMap = new Map<string, any>()
      for (const r of candidates) {
        const t = String(r.symbol ?? r.ticker ?? '').toUpperCase()
        if (t && !fmpMap.has(t)) fmpMap.set(t, r)
      }

      const results: ScreenerRow[] = []
      for (const [ticker, ext] of extMap) {
        if (ext.preMarketPrice == null || ext.preMarketVolume == null || ext.preMarketVolume === 0) continue
        const fmp = fmpMap.get(ticker) ?? {}
        results.push({
          ticker,
          name: fmp.name ?? fmp.companyName ?? ticker,
          price: ext.regularMarketPrice,
          change: ext.preMarketChange ?? 0,
          changePct: ext.preMarketChangePct ?? 0,
          volume: ext.preMarketVolume,
          marketCap: fmp.marketCap != null ? Number(fmp.marketCap) : null,
          extra: {
            preMarketPrice: ext.preMarketPrice.toFixed(2),
            preMarketChange: (ext.preMarketChange ?? 0).toFixed(2),
            preMarketChangePct: (ext.preMarketChangePct ?? 0).toFixed(2),
            preMarketVolume: ext.preMarketVolume,
            marketState: ext.marketState ?? 'PRE',
          },
        })
      }

      return results
        .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
        .slice(0, limit)
    } catch (err) {
      this.logger.error(`Most active pre-market failed: ${err.message}`)
      return []
    }
  }

  // ── Most active after-hours (sorted by session volume) ──────────────────
  async getMostActiveAfterHours(limit = 10): Promise<ScreenerRow[]> {
    try {
      const [gainers, losers, actives] = await Promise.all([
        this.fmpService.getGainers().catch(() => []),
        this.fmpService.getLosers().catch(() => []),
        this.fmpService.getMostActive().catch(() => []),
      ])
      const candidates = [...gainers, ...losers, ...actives]
      const fmpTickers = [...new Set(
        candidates.map((r: any) => String(r.symbol ?? r.ticker ?? '').toUpperCase()).filter(Boolean)
      )]
      const tickers = fmpTickers.length >= 3 ? fmpTickers : await this.dbTickerUniverse(60)
      if (tickers.length === 0) return []

      const extMap = await this.yahooService.getExtendedHoursQuotes(tickers)
      const fmpMap = new Map<string, any>()
      for (const r of candidates) {
        const t = String(r.symbol ?? r.ticker ?? '').toUpperCase()
        if (t && !fmpMap.has(t)) fmpMap.set(t, r)
      }

      const results: ScreenerRow[] = []
      for (const [ticker, ext] of extMap) {
        if (ext.postMarketPrice == null || ext.postMarketVolume == null || ext.postMarketVolume === 0) continue
        const fmp = fmpMap.get(ticker) ?? {}
        results.push({
          ticker,
          name: fmp.name ?? fmp.companyName ?? ticker,
          price: ext.regularMarketPrice,
          change: ext.postMarketChange ?? 0,
          changePct: ext.postMarketChangePct ?? 0,
          volume: ext.postMarketVolume,
          marketCap: fmp.marketCap != null ? Number(fmp.marketCap) : null,
          extra: {
            postMarketPrice: ext.postMarketPrice.toFixed(2),
            postMarketChange: (ext.postMarketChange ?? 0).toFixed(2),
            postMarketChangePct: (ext.postMarketChangePct ?? 0).toFixed(2),
            postMarketVolume: ext.postMarketVolume,
            marketState: ext.marketState ?? 'POST',
          },
        })
      }

      return results
        .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
        .slice(0, limit)
    } catch (err) {
      this.logger.error(`Most active after-hours failed: ${err.message}`)
      return []
    }
  }
}
