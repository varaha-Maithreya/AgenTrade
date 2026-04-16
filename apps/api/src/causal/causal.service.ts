import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'
import { Neo4jService } from '../neo4j/neo4j.service'
import { INDUSTRY_GRAPH } from '../config/industry-graph'

@Injectable()
export class CausalService {
  private readonly logger = new Logger(CausalService.name)

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
    private neo4j: Neo4jService,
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
      const text = await this.gemini.generate(prompt, { temperature: 0.2, maxTokens: 2500 })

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
      location:      r.locationData ? JSON.parse(r.locationData) : null,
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

  async getGraphDataForEvent(title: string) {
    if (!this.neo4j.isConfigured) return { nodes: [], links: [] }

    try {
      const result = await this.neo4j.read(
        `MATCH (a:Article {title: $title})
         OPTIONAL MATCH (a)-[m:MENTIONS]->(c:Company)
         OPTIONAL MATCH (c)-[b:BELONGS_TO]->(s:Sector)
         OPTIONAL MATCH (a)-[i:IMPACTS]->(s2:Sector)
         OPTIONAL MATCH (a)-[l:LOCATED_IN]->(loc:Location)
         RETURN a, m, c, b, s, i, s2, l, loc`,
        { title }
      )
      
      const nodes = new Map<string, any>()
      const links: any[] = []

      for (const record of result.records) {
        const a = record.get('a')
        if (a) nodes.set(a.elementId, { id: a.elementId, label: 'Article', ...a.properties })

        const c = record.get('c')
        if (c) nodes.set(c.elementId, { id: c.elementId, label: 'Company', ...c.properties })

        const s = record.get('s')
        if (s) nodes.set(s.elementId, { id: s.elementId, label: 'Sector', ...s.properties })

        const s2 = record.get('s2')
        if (s2) nodes.set(s2.elementId, { id: s2.elementId, label: 'Sector', ...s2.properties })
        
        const loc = record.get('loc')
        if (loc) nodes.set(loc.elementId, { id: loc.elementId, label: 'Location', ...loc.properties })

        const m = record.get('m')
        if (a && c && m) links.push({ source: a.elementId, target: c.elementId, type: 'MENTIONS', ...m.properties })

        const b = record.get('b')
        if (c && s && b) links.push({ source: c.elementId, target: s.elementId, type: 'BELONGS_TO', ...b.properties })

        const i = record.get('i')
        if (a && s2 && i) links.push({ source: a.elementId, target: s2.elementId, type: 'IMPACTS', ...i.properties })
        
        const lRel = record.get('l')
        if (a && loc && lRel) links.push({ source: a.elementId, target: loc.elementId, type: 'LOCATED_IN' })
      }

      // Deduplicate links based on source/target
      const uniqueLinks = links.filter((v, i, a) => a.findIndex(t => (t.source === v.source && t.target === v.target)) === i)

      return {
        nodes: Array.from(nodes.values()),
        links: uniqueLinks
      }
    } catch (err) {
      this.logger.error(`Failed to fetch graph data for event: ${err.message}`)
      return { nodes: [], links: [] }
    }
  }

  async getGeospatialNodes(hours = 24) {
    if (!this.neo4j.isConfigured) return []

    try {
      const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
      const result = await this.neo4j.read(
        `MATCH (a:Article)-[:LOCATED_IN]->(l:Location)
         WHERE a.publishedAt >= datetime($since)
         RETURN a, l
         ORDER BY a.publishedAt DESC
         LIMIT 1000`,
        { since }
      )

      return result.records.map(r => {
        const a = r.get('a').properties
        const l = r.get('l').properties
        return {
          id: r.get('a').elementId,
          title: a.title,
          sentiment: a.sentiment,
          eventType: a.eventType,
          severity: a.severity,
          publishedAt: a.publishedAt,
          location: {
            name: l.name,
            lat: l.lat,
            lon: l.lon
          }
        }
      })
    } catch (err) {
      this.logger.error(`Failed to fetch geospatial nodes: ${err.message}`)
      return []
    }
  }

  async seedSyntheticEvents() {
    if (!this.neo4j.isConfigured) return

    const { randomUUID } = require('crypto')
    const SYNTHETIC_EVENTS = [
      { city: 'Tokyo', lat: 35.6762, lon: 139.6503, country: 'Japan', type: 'monetary_policy', severity: 'high', title: 'BoJ Unexpectedly Hikes Interest Rates' },
      { city: 'London', lat: 51.5074, lon: -0.1278, country: 'UK', type: 'regulatory_change', severity: 'medium', title: 'FCA Proposes Sweeping AI Trading Regulations' },
      { city: 'New York', lat: 40.7128, lon: -74.0060, country: 'USA', type: 'earnings_beat', severity: 'medium', title: 'Major Investment Banks Report Record Q1 Profits' },
      { city: 'Beijing', lat: 39.9042, lon: 116.4074, country: 'China', type: 'geopolitical_tension', severity: 'critical', title: 'New Export Controls Imposed on Rare Earth Metals' },
      { city: 'Taipei', lat: 25.0330, lon: 121.5654, country: 'Taiwan', type: 'supply_shock', severity: 'critical', title: 'Power Grid Failure Disrupts Major Semiconductor Fabs' },
      { city: 'Frankfurt', lat: 50.1109, lon: 8.6821, country: 'Germany', type: 'economic_data', severity: 'medium', title: 'Eurozone Industrial Output Shrinks For 3rd Consecutive Month' },
      { city: 'Mumbai', lat: 19.0760, lon: 72.8777, country: 'India', type: 'merger_acquisition', severity: 'high', title: 'Tech Conglomerate Announces $40B Foundry Acquisition' },
      { city: 'Riyadh', lat: 24.7136, lon: 46.6753, country: 'UAE', type: 'commodity_shock', severity: 'high', title: 'OPEC+ Agrees to Deepen Production Cuts' },
      { city: 'San Francisco', lat: 37.7749, lon: -122.4194, country: 'USA', type: 'tech_breakthrough', severity: 'critical', title: 'AGI Benchmark Surpassed by New Foundation Model' },
      { city: 'Washington DC', lat: 38.9072, lon: -77.0369, country: 'USA', type: 'regulatory_change', severity: 'critical', title: 'DOJ Initiates Antitrust Sweep Across Big Tech' },
      { city: 'Singapore', lat: 1.3521, lon: 103.8198, country: 'Singapore', type: 'currency_crisis', severity: 'medium', title: 'MAS Widens Exchange Rate Band Amid Volatility' }
    ]

    const totalEvents = 400
    const now = new Date()

    for (let i = 0; i < totalEvents; i++) {
      const base = SYNTHETIC_EVENTS[Math.floor(Math.random() * SYNTHETIC_EVENTS.length)]
      
      const r = 2.5 * Math.sqrt(Math.random())
      const theta = Math.random() * 2 * Math.PI
      const lat = base.lat + r * Math.cos(theta)
      const lon = base.lon + r * Math.sin(theta) / Math.cos(base.lat * Math.PI / 180)
      
      const eventTime = new Date(now.getTime() - Math.random() * 48 * 60 * 60 * 1000)
      const baseSentiment = base.severity === 'critical' ? -0.8 : base.severity === 'high' ? -0.4 : 0.2
      const sentiment = Math.max(-1, Math.min(1, baseSentiment + (Math.random() * 0.4 - 0.2)))
      const articleId = `syn-${randomUUID()}`

      await this.neo4j.write(
        `MERGE (a:Article {id: $id}) 
         SET a.title = $title, a.sentiment = $sentiment, a.eventType = $eventType, a.severity = $severity, a.publishedAt = datetime($publishedAt)
         MERGE (l:Location {name: $locName})
         SET l.country = $country, l.lat = $lat, l.lon = $lon
         MERGE (a)-[:LOCATED_IN]->(l)`,
        {
          id: articleId,
          title: `[INTEL] ${base.title} - Sector Update`,
          sentiment,
          eventType: base.type,
          severity: base.severity,
          publishedAt: eventTime.toISOString(),
          locName: `${base.city} Zone ${Math.floor(Math.random() * 100)}`,
          country: base.country,
          lat,
          lon
        }
      )
    }
  }
}