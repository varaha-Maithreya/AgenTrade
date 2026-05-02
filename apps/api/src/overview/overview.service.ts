import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { FmpService } from '../fmp/fmp.service'

/**
 * Maps AgenTrade sector slugs → FMP's S&P 500 constituent sector strings.
 * Source: https://site.financialmodelingprep.com/developer/docs/stable/sp-500-companies
 */
const SLUG_TO_SP500_SECTOR: Record<string, string> = {
  technology:        'Information Technology',
  finance:           'Financials',
  healthcare:        'Health Care',
  energy:            'Energy',
  defense:           'Industrials',
  consumer:          'Consumer Discretionary',
  resources:         'Materials',
  manufacturing:     'Industrials',
  water_environment: 'Utilities',
  food_agriculture:  'Consumer Staples',
  shipping:          'Industrials',
  communications:    'Communication Services',
  real_estate:       'Real Estate',
}

@Injectable()
export class OverviewService {
  constructor(
    private prisma: PrismaService,
    private fmpService: FmpService,
  ) {}

  private deriveSignalScore(changePct: number, signalScore?: number | null, finalScore?: number | null) {
    if (typeof finalScore === 'number') return finalScore
    if (typeof signalScore === 'number') return signalScore
    return Math.max(20, Math.min(80, 50 + changePct * 5))
  }

  private deriveSignalLabel(changePct: number, signalLabel?: string | null, finalLabel?: string | null) {
    if (finalLabel) return finalLabel
    if (signalLabel) return signalLabel
    if (changePct >= 3) return 'STRONG_BUY'
    if (changePct > 0.5) return 'BUY'
    if (changePct <= -3) return 'STRONG_SELL'
    if (changePct < -0.5) return 'SELL'
    return 'WATCH'
  }

  private buildFallbackSummary(sectorName: string, changePct: number) {
    const direction = changePct > 0 ? 'up' : changePct < 0 ? 'down' : 'flat'
    return `Live move ${direction} ${Math.abs(changePct).toFixed(2)}% in ${sectorName}`
  }

  async getOverview() {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const [signals, alerts, articles, sectors] = await Promise.all([
      this.prisma.signal.findMany({
        where: { generatedAt: { gte: since } },
        include: { article: true },
        orderBy: { generatedAt: 'desc' },
        take: 200,
      }),
      this.prisma.alert.findMany({
        where: { sentAt: { gte: since } },
        orderBy: { sentAt: 'desc' },
        take: 10,
      }),
      this.prisma.article.count({
        where: { fetchedAt: { gte: since } },
      }),
      this.prisma.sector.findMany({
        include: {
          companies: {
            where: { isActive: true },
            select: { ticker: true },
          },
        },
        orderBy: { name: 'asc' },
      }),
    ])

    // ── Weighted Global Sentiment ───────────────────────────────
    let totalWeight = 0
    let weightedScoreSum = 0
    const now = Date.now()

    signals.forEach(s => {
      // 1. Severity Weight
      let weight = 1.0
      const severity = s.article?.eventSeverity?.toLowerCase()
      if (severity === 'critical') weight = 5.0
      else if (severity === 'high') weight = 3.0
      else if (severity === 'medium') weight = 1.5

      // 2. Macro/Geopolitical Boost
      const eventType = s.article?.eventType?.toLowerCase() || ''
      if (eventType.includes('geopolitical') || eventType.includes('macro')) {
        weight *= 2.5 // Significant boost for market-moving macro events
      }

      // 3. Recency Decay (Exponential)
      // Age in hours
      const ageHours = (now - s.generatedAt.getTime()) / (1000 * 60 * 60)
      const decay = Math.exp(-0.05 * ageHours) // ~30% decay over 24 hours

      const finalWeight = weight * decay
      weightedScoreSum += s.score * finalWeight
      totalWeight += finalWeight
    })

    const globalSentiment = totalWeight > 0
      ? Math.round(weightedScoreSum / totalWeight)
      : 50

    // Batch all sector MF queries into ONE DB call instead of N
    const allSectorTickers = sectors.flatMap(s => s.companies.map(c => c.ticker))
    const mfSince = new Date(Date.now() - 72 * 60 * 60 * 1000) // 72h window — covers weekends/delays
    const allMFScores = await this.prisma.multiFactorScore.findMany({
      where: { ticker: { in: allSectorTickers }, computedAt: { gte: mfSince } },
      orderBy: { finalScore: 'desc' },
      select: { ticker: true, finalScore: true, finalLabel: true },
    })
    // Build best-score-per-ticker map in memory
    const mfByTicker = new Map<string, { ticker: string; finalScore: number; finalLabel: string | null }>()
    for (const mf of allMFScores) {
      const existing = mfByTicker.get(mf.ticker)
      if (!existing || mf.finalScore > existing.finalScore) mfByTicker.set(mf.ticker, mf)
    }

    // Fetch sector performance snapshot and PE snapshot in parallel — 2 API calls total
    const [perfSnapshot, peSnapshot] = await Promise.all([
      this.fmpService.getSectorPerformanceSnapshot().catch(() => []),
      this.fmpService.getSectorPeSnapshot().catch(() => []),
    ])

    // Build lookup maps from FMP sector name → data
    // FMP returns multiple rows per sector (one per exchange) — average them
    const perfByFmpSector = new Map<string, number>()
    for (const row of perfSnapshot) {
      const key = row.sector.toLowerCase()
      const existing = perfByFmpSector.get(key)
      perfByFmpSector.set(key, existing !== undefined ? (existing + row.averageChange) / 2 : row.averageChange)
    }
    const peByFmpSector = new Map<string, number>()
    for (const row of peSnapshot) {
      const key = row.sector.toLowerCase()
      const existing = peByFmpSector.get(key)
      peByFmpSector.set(key, existing !== undefined ? (existing + row.pe) / 2 : row.pe)
    }

    const sectorHeatmap = await Promise.all(sectors.map(async (sector) => {
      const sectorTickers = sector.companies.map((c) => c.ticker)
      const sectorSignals = signals.filter((s) => sectorTickers.includes(s.ticker))

      // In-memory MF lookup
      const topMF = sectorTickers
        .map(ticker => mfByTicker.get(ticker))
        .filter((mf): mf is NonNullable<typeof mf> => mf !== undefined)
        .reduce((best, mf) => (!best || mf.finalScore > best.finalScore ? mf : best), null as { ticker: string; finalScore: number; finalLabel: string | null } | null)

      // Weighted sector sentiment
      let sTotalWeight = 0
      let sWeightedSum = 0
      sectorSignals.forEach(s => {
        let weight = 1.0
        const severity = s.article?.eventSeverity?.toLowerCase()
        if (severity === 'critical') weight = 4.0
        else if (severity === 'high') weight = 2.5
        else if (severity === 'medium') weight = 1.2
        const ageHours = (now - s.generatedAt.getTime()) / (1000 * 60 * 60)
        const decay = Math.exp(-0.04 * ageHours)
        const finalWeight = weight * decay
        sWeightedSum += s.score * finalWeight
        sTotalWeight += finalWeight
      })
      const avgScore = sTotalWeight > 0 ? Math.round(sWeightedSum / sTotalWeight) : 50

      // Match this sector to FMP's taxonomy via SLUG_TO_SP500_SECTOR
      const fmpSectorName = SLUG_TO_SP500_SECTOR[sector.slug] ?? ''
      const realtimeChange = perfByFmpSector.get(fmpSectorName.toLowerCase()) ?? null
      const pe = peByFmpSector.get(fmpSectorName.toLowerCase()) ?? null

      const direction = realtimeChange !== null
        ? (realtimeChange > 0.3 ? 'bullish' : realtimeChange < -0.3 ? 'bearish' : 'neutral')
        : (avgScore >= 60 ? 'bullish' : avgScore <= 40 ? 'bearish' : 'neutral')

      return {
        sectorId: sector.slug,
        sectorName: sector.name,
        slug: sector.slug,
        avgScore,
        score: avgScore,
        direction,
        signalCount: sectorSignals.length,
        companyCount: sector.companies.length,
        topTicker: topMF?.ticker || sectorSignals[0]?.ticker || sector.companies[0]?.ticker || null,
        topScore: topMF?.finalScore || sectorSignals[0]?.score || null,
        realtimeChange,
        pe,
      }
    }))

    const macroArticles = await this.prisma.article.findMany({
      where: {
        fetchedAt: { gte: since },
        eventSeverity: { in: ['high', 'critical', 'medium'] },
      },
      orderBy: { publishedAt: 'desc' },
      take: 50,
    })

    const newSuggestions = alerts.filter((a) =>
      ['STRONG_BUY', 'STRONG_SELL', 'DIVERGENCE'].includes(a.type)
    ).length

    return {
      globalSentimentScore: globalSentiment,
      globalDirection:
        globalSentiment >= 60 ? 'bullish' :
        globalSentiment <= 40 ? 'bearish' :
        'neutral',
      macroEventsToday: macroArticles.length,
      macroEvents: macroArticles,
      articlesToday: articles,
      newSuggestions,
      sectorHeatmap,
      recentAlerts: alerts,
      lastUpdated: new Date().toISOString(),
    }
  }

  async getSectorCompanies(slug: string, _mode?: string, limit = 20) {
    if (slug === 'miscellaneous') {
      return this.getMiscellaneousMarketMovers()
    }
    return this.getSectorCompaniesDynamic(slug, limit)
  }

  private async getSectorCompaniesDynamic(slug: string, limit: number) {
    const sector = await this.prisma.sector.findUnique({
      where: { slug },
      include: {
        companies: {
          where: { isActive: true },
          select: { ticker: true },
          orderBy: { ticker: 'asc' },
        },
      },
    })
    if (!sector) return null

    // Sector detail should reflect the sector's synced company universe.
    // Fall back to S&P 500 constituents only when the sector has no active DB members.
    let sectorTickers: string[] = sector.companies.map(c => c.ticker)

    if (sectorTickers.length === 0) {
      const fmpSectorName = SLUG_TO_SP500_SECTOR[slug]
      const constituents: any[] = await this.fmpService.getSp500Constituents().catch(() => [])
      sectorTickers = constituents
        .filter(c => fmpSectorName && (c.sector ?? '').toLowerCase() === fmpSectorName.toLowerCase())
        .map(c => String(c.symbol ?? '').toUpperCase())
        .filter(Boolean)
    }

    if (sectorTickers.length === 0) {
      return {
        sector: { id: sector.id, name: sector.name, slug: sector.slug, description: sector.description },
        companies: [],
        tickers: [],
      }
    }

    // Fetch live quotes via exchange batch (NYSE + NASDAQ = 2 calls, then filter).
    // Falls back to individual parallel calls only if both batch calls fail.
    const liveQuotes = await this.fmpService.getQuotesForTickers(sectorTickers)

    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

    // Enrich with DB signals & multifactor scores (where available)
    const tickersToEnrich = liveQuotes.length > 0
      ? liveQuotes.map(q => q.ticker)
      : sectorTickers

    const dbCompanies = await this.prisma.company.findMany({
      where: { ticker: { in: tickersToEnrich } },
      include: {
        quotes: { orderBy: { fetchedAt: 'desc' }, take: 1 },
        signals: {
          where: { generatedAt: { gte: since } },
          orderBy: { generatedAt: 'desc' },
          take: 1,
        },
        multiFactorScores: {
          where: { computedAt: { gte: since } },
          orderBy: { computedAt: 'desc' },
          take: 1,
        },
      },
    })
    const dbMap = new Map(dbCompanies.map(c => [c.ticker, c]))

    let mapped: Array<{
      ticker: string; name: string; score: number; label: string
      signalSummary: string; price: number | null; changePct: number
      finalScore: number; finalLabel: string
      _changePct: number; _marketCap: number
    }>

    if (liveQuotes.length > 0) {
      mapped = liveQuotes.map(q => {
        const db = dbMap.get(q.ticker)
        const signal = db?.signals?.[0]
        const mf = db?.multiFactorScores?.[0]
        // FMP batch returns changesPercentage=0 on weekends/after-hours.
        // Fall back to last stored changePct from DB so the column is never blank.
        const dbQuote = db?.quotes?.[0]
        const changePct = q.changePct !== 0 ? q.changePct : (dbQuote?.changePct ?? 0)
        const derivedScore = this.deriveSignalScore(changePct, signal?.score, mf?.finalScore)
        const derivedLabel = this.deriveSignalLabel(changePct, signal?.label, mf?.finalLabel)
        return {
          ticker: q.ticker,
          name: db?.name ?? q.name,
          score: signal?.score ?? derivedScore,
          label: signal?.label ?? derivedLabel,
          signalSummary: signal?.explanation ?? this.buildFallbackSummary(sector.name, changePct),
          price: q.price || dbQuote?.price || null,
          changePct,
          finalScore: derivedScore,
          finalLabel: derivedLabel,
          _changePct: changePct,
          _marketCap: q.marketCap,
        }
      })
    } else {
      // All FMP quote calls failed — use stored DB quotes
      mapped = dbCompanies.map(company => {
        const quote = company.quotes[0]
        const price = quote?.price ?? null
        const prevClose = quote?.prevClose ?? null
        const storedPct = quote?.changePct ?? 0
        const changePct = storedPct !== 0
          ? storedPct
          : (price != null && prevClose != null && prevClose !== 0
            ? ((price - prevClose) / prevClose) * 100
            : 0)
        const signal = company.signals[0]
        const mf = company.multiFactorScores[0]
        const derivedScore = this.deriveSignalScore(changePct, signal?.score, mf?.finalScore)
        const derivedLabel = this.deriveSignalLabel(changePct, signal?.label, mf?.finalLabel)
        return {
          ticker: company.ticker,
          name: company.name,
          score: signal?.score ?? derivedScore,
          label: signal?.label ?? derivedLabel,
          signalSummary: signal?.explanation ?? this.buildFallbackSummary(sector.name, changePct),
          price,
          changePct,
          finalScore: derivedScore,
          finalLabel: derivedLabel,
          _changePct: changePct,
          _marketCap: quote?.marketCap ?? 0,
        }
      })
    }

    // Sort by live momentum — biggest movers first
    mapped.sort((a, b) => Math.abs(b._changePct) - Math.abs(a._changePct) || b._marketCap - a._marketCap)

    const sliced = mapped.slice(0, limit).map(({ _changePct, _marketCap, ...item }) => item)
    return {
      sector: {
        id: sector.id,
        name: sector.name,
        slug: sector.slug,
        description: sector.description,
      },
      companies: sliced,
      tickers: sliced,
    }
  }

  private async getMiscellaneousMarketMovers() {
    const [actives, gainers, losers] = await Promise.all([
      this.fmpService.getMostActive().catch(() => []),
      this.fmpService.getGainers().catch(() => []),
      this.fmpService.getLosers().catch(() => []),
    ])

    // Combine and deduplicate — actives first, then extreme movers
    const seen = new Set<string>()
    const combined: any[] = []
    for (const item of [...actives, ...gainers, ...losers]) {
      const ticker = item.symbol ?? item.ticker
      if (!ticker || seen.has(ticker)) continue
      seen.add(ticker)
      combined.push(item)
    }

    // Sort by absolute % change (most volatile first)
    combined.sort((a, b) => {
      const pctA = Math.abs(Number(a.changesPercentage ?? a.changePercent ?? a.changePct ?? 0))
      const pctB = Math.abs(Number(b.changesPercentage ?? b.changePercent ?? b.changePct ?? 0))
      return pctB - pctA
    })

    const companies = combined.slice(0, 20).map((item) => {
      const price = Number(item.price ?? 0)
      const prevClose = Number(item.previousClose ?? item.prevClose ?? 0)
      const rawPct = Number(item.changesPercentage ?? item.changePercent ?? item.changePct ?? 0)
      const changePct = rawPct !== 0
        ? rawPct
        : (prevClose !== 0 ? ((price - prevClose) / prevClose) * 100 : 0)
      return {
        ticker: item.symbol ?? item.ticker,
        name: item.name ?? item.companyName ?? item.symbol ?? item.ticker,
        price: price || null,
        changePct,
        score: 50,
        label: changePct > 0 ? 'BUY' : changePct < 0 ? 'SELL' : 'WATCH',
        signalSummary: `Volume: ${item.volume != null ? Number(item.volume).toLocaleString() : 'N/A'}`,
        finalScore: 50 + Math.min(Math.max(changePct * 2, -50), 50),
        finalLabel: changePct >= 3 ? 'STRONG BUY' : changePct >= 1 ? 'BUY' : changePct <= -3 ? 'STRONG SELL' : changePct <= -1 ? 'SELL' : 'WATCH',
      }
    })

    return {
      sector: {
        id: 'miscellaneous',
        name: 'Most Active & Volatile',
        slug: 'miscellaneous',
        description: 'Live market movers — most active, biggest gainers and losers right now',
      },
      companies,
    }
  }
}