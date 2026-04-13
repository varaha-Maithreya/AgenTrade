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

    // Build the prompt for Gemini
    const prompt = `You are a senior macro market analyst at a quantitative hedge fund. A market-moving event has been detected from our news pipeline.

EVENT HEADLINE: ${event.title}
DECLARED TYPE: ${event.eventType === 'unknown' ? 'needs classification' : event.eventType}
SEVERITY: ${event.severity}

STEP 1 — CLASSIFY the event type if "unknown". Choose from: rate_decision, earnings_beat, earnings_miss, geopolitical_tension, regulatory_change, supply_shock, merger_acquisition, economic_data, commodity_shock, currency_crisis, bankruptcy, sector_rotation, or other.

STEP 2 — MAP the industry causal chain. Based on the event, determine which sectors and stocks are affected.

INDUSTRY KNOWLEDGE BASE (pre-computed impact graph for this event type):
${Array.isArray(graph)
  ? graph.map((g: any) => `- ${g.sector}: ${g.direction} impact, confidence ${(g.confidence * 100).toFixed(0)}%, timeline: ${g.timeline}`).join('\n')
  : 'Use your knowledge of macro effects on industry sectors'}

LIVE MARKET DATA — TODAY'S TOP SIGNALS BY SECTOR:
${Object.entries(sectorCompanies).map(([sector, companies]) =>
  `${sector}: ${(companies as any[]).map((c: any) => `${c.ticker} score=${c.score}`).join(', ')}`
).join('\n') || 'No live signal data available'}

USER PORTFOLIO EXPOSURE: ${portfolioContext}

STEP 3 — PRODUCE a rigorous structured analysis. Be specific and actionable. Reference actual tickers from the signal data where possible.

Respond ONLY with valid JSON in this exact format:
{
  "headline": "One sentence: what happened and what it means for markets",
  "severity": "low|medium|high|critical",
  "eventType": "the classified event type",
  "causalChain": [
    { "step": 1, "cause": "specific thing that happened", "effect": "direct market consequence", "timeline": "immediate|days|weeks|months" },
    { "step": 2, "cause": "consequence from step 1", "effect": "second-order effect", "timeline": "days|weeks|months" },
    { "step": 3, "cause": "second-order effect", "effect": "long-term structural impact", "timeline": "weeks|months|quarters" }
  ],
  "sectorImpacts": [
    { "sector": "sector name", "direction": "bullish|bearish|neutral", "reasoning": "specific reason tied to this event", "topPick": "TICKER", "confidence": 0.85 }
  ],
  "portfolioExposure": {
    "overallRisk": "low|medium|high",
    "exposedHoldings": ["TICKER1", "TICKER2"],
    "suggestions": ["hedge with inverse ETF if X", "reduce exposure to sector Y because Z"]
  },
  "watchlist": ["TICKER1", "TICKER2", "TICKER3"],
  "keyRisks": ["specific risk with probability context", "second key risk"],
  "timeHorizon": "short-term|medium-term|long-term"
}

Rules: Use real ticker symbols. Every claim must be tied to the event. No vague generalities. Confidence values must be 0.0-1.0 numbers.`

    try {
      const text = await this.gemini.generate(prompt, { temperature: 0.2, maxTokens: 2500 })

      // Extract JSON from response - handle markdown code blocks
      const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/) || text.match(/(\{[\s\S]*\})/)
      if (!jsonMatch) throw new Error('No JSON in response')

      const analysis = JSON.parse(jsonMatch[1] || jsonMatch[0])

      // Use classified eventType if original was unknown
      const resolvedEventType = event.eventType === 'unknown' ? (analysis.eventType || 'general') : event.eventType

      // Save to database
      const saved = await this.prisma.causalChain.create({
        data: {
          eventTitle:    event.title,
          eventType:     resolvedEventType,
          severity:      analysis.severity || event.severity,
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
        // Include unknown eventType — we'll classify it in the analysis prompt
      },
      orderBy: { fetchedAt: 'desc' },
      take: 5,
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