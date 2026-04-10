import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'
import { INDUSTRY_GRAPH } from '../config/industry-graph'

@Injectable()
export class CausalService {
  private readonly logger = new Logger(CausalService.name)

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
  ) {}

  async analyzeMacroEvent(event: {
    title: string
    eventType: string
    severity: string
    affectedSectors?: string[]
    portfolioTickers?: string[]
  }) {
    this.logger.log(`Running causal chain analysis for: ${event.title}`)

    // Get portfolio holdings for personalisation
    const holdings = await this.prisma.portfolioHolding.findMany({
      include: { company: { include: { sector: true } } },
    })

    // Get the causal graph for this event type
    const graph = INDUSTRY_GRAPH[event.eventType] || INDUSTRY_GRAPH['geopolitical_tension']
    const affectedSectors = Array.isArray(graph)
      ? graph.map((g: any) => g.sector)
      : []

    // Get top companies per affected sector from our signals
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const sectorCompanies: Record<string, any[]> = {}

    for (const sectorSlug of affectedSectors.slice(0, 5)) {
      const sector = await this.prisma.sector.findUnique({
        where: { slug: sectorSlug },
        include: { companies: true },
      })
      if (!sector) continue

      const tickers = sector.companies.map((c: any) => c.ticker)
      const signals = await this.prisma.signal.findMany({
        where: { ticker: { in: tickers }, generatedAt: { gte: since } },
        orderBy: { score: 'desc' },
        take: 5,
        include: { company: true },
      })

      sectorCompanies[sector.name] = signals.map((s: any) => ({
        ticker: s.ticker,
        name: s.company.name,
        score: s.score,
        label: s.label,
      }))
    }

    // Build portfolio exposure context
    const portfolioContext = holdings.length > 0
      ? holdings.map((h: any) =>
          `${h.ticker} (${h.company.sector.name}, weight: ${(h.weight * 100).toFixed(0)}%)`
        ).join(', ')
      : 'No portfolio holdings set up yet'

    // Build the prompt for Claude
    const prompt = `You are a macro market analyst. A significant market event has been detected.

EVENT: ${event.title}
TYPE: ${event.eventType}
SEVERITY: ${event.severity}

INDUSTRY IMPACT MAP (from our knowledge base):
${Array.isArray(graph)
  ? graph.map((g: any) => `- ${g.sector}: ${g.direction} impact, confidence ${(g.confidence * 100).toFixed(0)}%, timeline: ${g.timeline}`).join('\n')
  : 'General market impact'}

TOP COMPANIES BY SECTOR (from today's signals):
${Object.entries(sectorCompanies).map(([sector, companies]) =>
  `${sector}: ${(companies as any[]).map((c: any) => `${c.ticker}(${c.score})`).join(', ')}`
).join('\n')}

USER PORTFOLIO: ${portfolioContext}

Provide a structured macro analysis in this exact JSON format:
{
  "headline": "One sentence summary of the macro impact",
  "severity": "low|medium|high|critical",
  "causalChain": [
    { "step": 1, "cause": "what happened", "effect": "what it causes", "timeline": "immediate|days|weeks|months" }
  ],
  "sectorImpacts": [
    { "sector": "sector name", "direction": "bullish|bearish|neutral", "reasoning": "why", "topPick": "TICKER", "confidence": 0.0-1.0 }
  ],
  "portfolioExposure": {
    "overallRisk": "low|medium|high",
    "exposedHoldings": ["TICKER1", "TICKER2"],
    "suggestions": ["specific actionable suggestion 1", "specific actionable suggestion 2"]
  },
  "watchlist": ["TICKER1", "TICKER2", "TICKER3"],
  "keyRisks": ["risk 1", "risk 2"],
  "timeHorizon": "short-term|medium-term|long-term"
}

Be specific with ticker symbols. Reference actual companies from the sector data provided. Keep suggestions actionable and precise.`

    try {
      const text = await this.gemini.generate(prompt, { temperature: 0.3, maxTokens: 2000 })

      // Extract JSON from response
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (!jsonMatch) throw new Error('No JSON in response')

      const analysis = JSON.parse(jsonMatch[0])

      // Save to database
      const saved = await this.prisma.causalChain.create({
        data: {
          eventTitle:    event.title,
          eventType:     event.eventType,
          severity:      event.severity,
          headline:      analysis.headline,
          causalSteps:   JSON.stringify(analysis.causalChain),
          sectorImpacts: JSON.stringify(analysis.sectorImpacts),
          portfolioExposure: JSON.stringify(analysis.portfolioExposure),
          watchlistTickers:  JSON.stringify(analysis.watchlist),
          keyRisks:      JSON.stringify(analysis.keyRisks),
          timeHorizon:   analysis.timeHorizon,
          rawResponse:   text,
          analyzedAt:    new Date(),
        },
      })

      return { id: saved.id, ...analysis }

    } catch (err) {
      this.logger.error('Local LLM analysis failed:', err.message)
      throw err
    }
  }

  async getRecentAnalyses(limit = 10) {
    const rows = await this.prisma.causalChain.findMany({
      orderBy: { analyzedAt: 'desc' },
      take: limit,
    })

    return rows.map((r: any) => ({
      id:            r.id,
      eventTitle:    r.eventTitle,
      eventType:     r.eventType,
      severity:      r.severity,
      headline:      r.headline,
      causalSteps:   JSON.parse(r.causalSteps   || '[]'),
      sectorImpacts: JSON.parse(r.sectorImpacts || '[]'),
      portfolioExposure: JSON.parse(r.portfolioExposure || '{}'),
      watchlistTickers:  JSON.parse(r.watchlistTickers  || '[]'),
      keyRisks:      JSON.parse(r.keyRisks      || '[]'),
      timeHorizon:   r.timeHorizon,
      analyzedAt:    r.analyzedAt,
    }))
  }

  async detectAndAnalyzeHighSeverityEvents() {
    // Find recent high-severity articles not yet analyzed
    const since = new Date(Date.now() - 6 * 60 * 60 * 1000) // last 6 hours
    const articles = await this.prisma.article.findMany({
      where: {
        fetchedAt:     { gte: since },
        eventSeverity: { in: ['high', 'critical'] },
        eventType:     { not: 'unknown' },
      },
      orderBy: { fetchedAt: 'desc' },
      take: 3,
    })

    for (const article of articles) {
      try {
        await this.analyzeMacroEvent({
          title:     article.title,
          eventType: article.eventType || 'geopolitical_tension',
          severity:  article.eventSeverity || 'high',
        })
      } catch (err) {
        this.logger.warn(`Auto-analysis failed for article ${article.id}`)
      }
    }
  }
}