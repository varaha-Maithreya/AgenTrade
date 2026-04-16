import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { Job } from 'bullmq'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'
import { Neo4jService } from '../neo4j/neo4j.service'
import { INDUSTRY_GRAPH } from '../config/industry-graph'

interface MacroAnalysisJob {
  title: string
  eventType: string
  severity: string
  affectedSectors?: string[]
  portfolioTickers?: string[]
}

@Processor('macro-analysis')
export class CausalProcessor extends WorkerHost {
  private readonly logger = new Logger(CausalProcessor.name)

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
    private neo4j: Neo4jService,
  ) {
    super()
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error) {
    this.logger.error(`Macro Analysis Job ${job.id} failed: ${error.message}`, error.stack)
  }

  async process(job: Job<MacroAnalysisJob>): Promise<any> {
    const event = job.data
    this.logger.log(`[Queue] Running causal chain analysis for: ${event.title}`)

    // Check if we already analyzed this exact title recently
    const existing = await this.prisma.causalChain.findFirst({
      where: { eventTitle: event.title },
      orderBy: { analyzedAt: 'desc' }
    })
    
    // If analyzed in last 12 hours, skip to save tokens/rate limits
    if (existing && (Date.now() - existing.analyzedAt.getTime() < 12 * 60 * 60 * 1000)) {
      this.logger.log(`Skipping analysis for "${event.title}" - already analyzed in last 12h`)
      return existing
    }

    // Get portfolio holdings for personalisation
    const holdings = await this.prisma.portfolioHolding.findMany({
      include: { company: { include: { sector: true } } },
    })

    // Graph DB Traversal (Context-Augmented Generation)
    let graphContext = 'No Graph Data Available'
    let eventLocation = null
    try {
      if (this.neo4j.isConfigured) {
        const result = await this.neo4j.read(
          `MATCH (a:Article {title: $title})
           OPTIONAL MATCH (a)-[:LOCATED_IN]->(l:Location)
           OPTIONAL MATCH (a)-[m:MENTIONS]->(c:Company)-[:BELONGS_TO]->(s:Sector)
           RETURN l.name as location, l.lat as lat, l.lon as lon, 
                  collect(DISTINCT s.name) as sectors, 
                  collect(DISTINCT c.ticker) as tickers`,
          { title: event.title }
        )
        if (result.records.length > 0) {
          const r = result.records[0]
          const loc = r.get('location')
          if (loc) {
            eventLocation = { name: loc, lat: r.get('lat'), lon: r.get('lon') }
          }
          const sectors = r.get('sectors')
          const tickers = r.get('tickers')
          graphContext = `Graph Traversal Results:\nLocation: ${loc || 'Global'}\nDirectly Mentioned Entities: ${tickers.join(', ')}\nDirectly Impacted Sectors: ${sectors.join(', ')}`
        }
      }
    } catch (err) {
      this.logger.warn(`Graph traversal failed for ${event.title}`)
    }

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

GRAPH DATABASE CAUSAL CONTEXT:
${graphContext}

STEP 1 — CLASSIFY the event type if "unknown". Choose from: rate_decision, earnings_beat, earnings_miss, geopolitical_tension, regulatory_change, supply_shock, merger_acquisition, economic_data, commodity_shock, currency_crisis, bankruptcy, sector_rotation, or other.

STEP 2 — MAP the industry causal chain. Based on the event and the Graph Context, determine which sectors and stocks are affected (First, Second, and Third order effects).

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
  "location": { "name": "City/Country", "lat": 0.0, "lon": 0.0 },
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

Rules: Use real ticker symbols. Every claim must be tied to the event. No vague generalities. Confidence values must be 0.0-1.0 numbers. If location is provided in Graph Context, echo it back in the location object.`

    try {
      // Use lower temperature for consistency in JSON
      const text = await this.gemini.generate(prompt, { temperature: 0.1, maxTokens: 2500 })

      // Extract JSON from response - handle markdown code blocks
      const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/) || text.match(/(\{[\s\S]*\})/)
      if (!jsonMatch) throw new Error('No JSON in response')

      const analysis = JSON.parse(jsonMatch[1] || jsonMatch[0])

      // Use classified eventType if original was unknown
      const resolvedEventType = event.eventType === 'unknown' ? (analysis.eventType || 'general') : event.eventType
      
      // Override analysis location if we had exact coordinates from Graph DB
      if (eventLocation) {
        analysis.location = eventLocation
      }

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
          locationData:  analysis.location ? JSON.stringify(analysis.location) : null,
        },
      })

      this.logger.log(`Successfully analyzed and saved macro event: ${event.title}`)
      return { id: saved.id, ...analysis }

    } catch (err) {
      this.logger.error(`Macro analysis failed for ${event.title}: ${err.message}`)
      throw err // Rethrow to trigger BullMQ retry
    }
  }
}
