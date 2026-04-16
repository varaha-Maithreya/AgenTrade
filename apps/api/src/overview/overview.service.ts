import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { SectorScraperService } from '../common/sector-scraper.service'
import { FmpService } from '../fmp/fmp.service'

@Injectable()
export class OverviewService {
  constructor(
    private prisma: PrismaService,
    private sectorScraper: SectorScraperService,
    private fmpService: FmpService,
  ) {}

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

    const sectorHeatmap = await Promise.all(sectors.map(async (sector) => {
      const sectorTickers = sector.companies.map((c) => c.ticker)
      const sectorSignals = signals.filter((s) => sectorTickers.includes(s.ticker))

      // In-memory lookup — no DB query per sector
      const topMF = sectorTickers
        .map(ticker => mfByTicker.get(ticker))
        .filter((mf): mf is NonNullable<typeof mf> => mf !== undefined)
        .reduce((best, mf) => (!best || mf.finalScore > best.finalScore ? mf : best), null as { ticker: string; finalScore: number; finalLabel: string | null } | null)

      // ── Weighted Sector Sentiment ───────────────────────────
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

      const avgScore = sTotalWeight > 0
        ? Math.round(sWeightedSum / sTotalWeight)
        : 50

      const direction =
        avgScore >= 60 ? 'bullish' :
        avgScore <= 40 ? 'bearish' :
        'neutral'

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
        realtimeChange: null,
      }
    }))

    // Try FMP sector performance first (reliable), fall back to Yahoo scraper
    let realtimeSectors = await this.sectorScraper.getSectorPerformances().catch(() => [])
    
    // If Yahoo scraper returned no data or all zeros, try FMP
    const hasRealData = realtimeSectors.some(s => s.changePercent !== 0)
    if (!hasRealData && this.fmpService.isConfigured()) {
      try {
        const fmpSectors = await this.fmpService.getSectorPerformance()
        if (Array.isArray(fmpSectors) && fmpSectors.length > 0) {
          realtimeSectors = fmpSectors.map((s: any) => ({
            sector: s.sector || s.name || '',
            changePercent: Number(s.changesPercentage ?? s.change ?? 0),
            tickers: [],
          }))
        }
      } catch { /* FMP also failed — proceed without realtime data */ }
    }
    
    if (realtimeSectors.length > 0) {
      for (const realtime of realtimeSectors) {
        const sector = sectorHeatmap.find(s => 
          s.sectorName.toLowerCase().includes(realtime.sector.toLowerCase().split(' ')[0])
        )
        if (sector) {
          sector.realtimeChange = realtime.changePercent
          if (realtime.tickers[0]) {
            sector.topTicker = sector.topTicker || realtime.tickers[0].ticker
          }
        }
      }
    }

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

  async getSectorCompanies(slug: string, mode: 'static' | 'dynamic' = 'static', limit = 20) {
    if (slug === 'miscellaneous') {
      return this.getMiscellaneousMarketMovers()
    }

    if (mode === 'dynamic') {
      const dynamic = await this.getSectorCompaniesDynamic(slug, limit)
      if (dynamic) return dynamic
    }

    return this.getSectorCompaniesStatic(slug)
  }

  private async getSectorCompaniesStatic(slug: string) {

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const sector = await this.prisma.sector.findUnique({
      where: { slug },
      include: {
        companies: {
          where: { isActive: true },
          include: {
            signals: {
              where: {
                generatedAt: { gte: since },
              },
              orderBy: { generatedAt: 'desc' },
              take: 1,
            },
            quotes: {
              orderBy: { fetchedAt: 'desc' },
              take: 1,
            },
            multiFactorScores: {
              orderBy: { computedAt: 'desc' },
              take: 1,
            },
          },
          orderBy: { ticker: 'asc' },
        },
      },
    })

    if (!sector) return null

    const companies = sector.companies.map((company) => {
      const quote = company.quotes[0]
      const price = quote?.price ?? null
      const prevClose = quote?.prevClose ?? null
      const storedChangePct = quote?.changePct ?? null
      const changePct = (storedChangePct !== null && storedChangePct !== 0)
        ? storedChangePct
        : (price != null && prevClose != null && prevClose !== 0
          ? ((price - prevClose) / prevClose) * 100
          : storedChangePct)
      return {
      ticker: company.ticker,
      name: company.name,
      score: company.signals[0]?.score ?? 50,
      label: company.signals[0]?.label ?? 'WATCH',
      signalSummary:
        company.signals[0]?.explanation ||
        'No recent signals',
      price,
      changePct,
      finalScore: company.multiFactorScores[0]?.finalScore ?? 50,
      finalLabel: company.multiFactorScores[0]?.finalLabel ?? 'WATCH',
    }
    })

    return {
      sector: {
        id: sector.id,
        name: sector.name,
        slug: sector.slug,
        description: sector.description,
      },
      companies,
    }
  }

  private async getSectorCompaniesDynamic(slug: string, limit: number) {
    const sector = await this.prisma.sector.findUnique({
      where: { slug },
      select: { id: true, name: true, slug: true, description: true },
    })
    if (!sector) return null

    const raw = await this.fmpService.getStockScreener({
      sector: sector.name,
      isEtf: false,
      isFund: false,
      limit: Math.max(limit * 4, 60),
    }).catch(() => [])

    const rows = Array.isArray(raw) ? raw : []
    const candidates = rows
      .map((r: any) => ({
        ticker: String(r.symbol ?? r.ticker ?? '').toUpperCase(),
        name: r.companyName ?? r.name ?? '',
        price: Number(r.price ?? 0),
        changePct: Number(r.changesPercentage ?? r.changePercent ?? r.changePct ?? 0),
        marketCap: Number(r.marketCap ?? 0),
      }))
      .filter((r) => r.ticker.length > 0)

    if (candidates.length === 0) {
      const localSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      const localCompanies = await this.prisma.company.findMany({
        where: { isActive: true, sector: { slug } },
        include: {
          quotes: {
            orderBy: { fetchedAt: 'desc' },
            take: 1,
          },
          signals: {
            where: { generatedAt: { gte: localSince } },
            orderBy: { generatedAt: 'desc' },
            take: 1,
          },
          multiFactorScores: {
            orderBy: { computedAt: 'desc' },
            take: 1,
          },
        },
      })

      const rankedLocal = localCompanies.map((company) => {
        const quote = company.quotes[0]
        const price = quote?.price ?? null
        const prevClose = quote?.prevClose ?? null
        const storedChangePct = quote?.changePct ?? 0
        const changePct = (storedChangePct !== 0)
          ? storedChangePct
          : (price != null && prevClose != null && prevClose !== 0
            ? ((price - prevClose) / prevClose) * 100
            : 0)
        const mf = company.multiFactorScores[0]
        const signal = company.signals[0]
        const mfScore = mf?.finalScore ?? 50
        const signalScore = signal?.score ?? 50
        const momentum = Math.max(-12, Math.min(12, changePct))
        const rankScore = mfScore * 0.65 + signalScore * 0.25 + (50 + momentum * 2) * 0.1
        return {
          ticker: company.ticker,
          name: company.name,
          score: signalScore,
          label: signal?.label ?? (changePct > 0 ? 'BUY' : changePct < 0 ? 'SELL' : 'WATCH'),
          signalSummary: signal?.explanation ?? `Dynamic sector selection (${sector.name})`,
          price,
          changePct,
          finalScore: Math.max(0, Math.min(100, Number(rankScore.toFixed(2)))),
          finalLabel:
            rankScore >= 75 ? 'STRONG BUY' :
            rankScore >= 60 ? 'BUY' :
            rankScore <= 30 ? 'STRONG SELL' :
            rankScore <= 40 ? 'SELL' :
            'WATCH',
          _rankScore: rankScore,
          _marketCap: quote?.marketCap ?? 0,
        }
      })

      rankedLocal.sort((a, b) => {
        if (b._rankScore !== a._rankScore) return b._rankScore - a._rankScore
        return b._marketCap - a._marketCap
      })

      return {
        sector: {
          id: sector.id,
          name: sector.name,
          slug: sector.slug,
          description: `${sector.description} (dynamic mode)`,
        },
        companies: rankedLocal.slice(0, limit).map(({ _rankScore, _marketCap, ...item }) => item),
      }
    }

    const tickers = [...new Set(candidates.map((c) => c.ticker))]
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const companies = await this.prisma.company.findMany({
      where: { ticker: { in: tickers } },
      include: {
        signals: {
          where: { generatedAt: { gte: since } },
          orderBy: { generatedAt: 'desc' },
          take: 1,
        },
        multiFactorScores: {
          orderBy: { computedAt: 'desc' },
          take: 1,
        },
      },
    })
    const companyMap = new Map(companies.map((c) => [c.ticker, c]))

    const ranked = candidates.map((c) => {
      const existing = companyMap.get(c.ticker)
      const mf = existing?.multiFactorScores?.[0]
      const signal = existing?.signals?.[0]
      const mfScore = mf?.finalScore ?? 50
      const signalScore = signal?.score ?? 50
      const momentum = Math.max(-12, Math.min(12, c.changePct))
      const rankScore = mfScore * 0.65 + signalScore * 0.25 + (50 + momentum * 2) * 0.1
      return {
        ticker: c.ticker,
        name: existing?.name ?? c.name ?? c.ticker,
        score: signalScore,
        label: signal?.label ?? (c.changePct > 0 ? 'BUY' : c.changePct < 0 ? 'SELL' : 'WATCH'),
        signalSummary: signal?.explanation ?? `Dynamic sector selection (${sector.name})`,
        price: c.price || null,
        changePct: c.changePct,
        finalScore: Math.max(0, Math.min(100, Number(rankScore.toFixed(2)))),
        finalLabel:
          rankScore >= 75 ? 'STRONG BUY' :
          rankScore >= 60 ? 'BUY' :
          rankScore <= 30 ? 'STRONG SELL' :
          rankScore <= 40 ? 'SELL' :
          'WATCH',
        _rankScore: rankScore,
        _marketCap: c.marketCap,
      }
    })

    ranked.sort((a, b) => {
      if (b._rankScore !== a._rankScore) return b._rankScore - a._rankScore
      return b._marketCap - a._marketCap
    })

    return {
      sector: {
        id: sector.id,
        name: sector.name,
        slug: sector.slug,
        description: `${sector.description} (dynamic mode)`,
      },
      companies: ranked.slice(0, limit).map(({ _rankScore, _marketCap, ...item }) => item),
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