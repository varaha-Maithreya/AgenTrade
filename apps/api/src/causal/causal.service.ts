import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { Neo4jService } from '../neo4j/neo4j.service'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'

@Injectable()
export class CausalService {
  private readonly logger = new Logger(CausalService.name)

  constructor(
    private prisma: PrismaService,
    private neo4j: Neo4jService,
    @InjectQueue('macro-analysis') private macroQueue: Queue,
  ) {}

  async analyzeMacroEvent(event: {
    title: string
    eventType: string
    severity: string
    affectedSectors?: string[]
    portfolioTickers?: string[]
  }) {
    this.logger.log(`Enqueuing macro analysis for: ${event.title}`)

    // Add to queue with retry logic
    const job = await this.macroQueue.add('analyze-macro', event, {
      attempts: 5,
      backoff: {
        type: 'exponential',
        delay: 60000, // Wait 1 minute before first retry, then 2, 4, 8, 16...
      },
      removeOnComplete: true,
    })

    return { jobId: job.id, message: 'Analysis enqueued' }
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
    const since = new Date(Date.now() - 48 * 60 * 60 * 1000) // last 48 hours
    const articles = await this.prisma.article.findMany({
      where: {
        fetchedAt:     { gte: since },
        eventSeverity: { in: ['medium', 'high', 'critical'] },
        // Include unknown eventType — we'll classify it in the analysis prompt
      },
      orderBy: { fetchedAt: 'desc' },
      take: 20,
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

  async getGeospatialNodes(hours = 72) {
    if (!this.neo4j.isConfigured) return []

    try {
      const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
      const result = await this.neo4j.read(
        `MATCH (a:Article)-[:LOCATED_IN]->(l:Location)
         WHERE a.publishedAt >= datetime($since)
         RETURN a, l
         ORDER BY a.publishedAt DESC
         LIMIT 2000`,
        { since }
      )

      return result.records.map(r => {
        const a = r.get('a').properties
        const l = r.get('l').properties
        
        // Convert Neo4j DateTime object to ISO string
        let publishedAt = a.publishedAt
        if (publishedAt && typeof publishedAt.toString === 'function') {
          publishedAt = publishedAt.toString()
        }

        return {
          id: r.get('a').elementId,
          title: a.title,
          sentiment: a.sentiment,
          eventType: a.eventType,
          severity: a.severity,
          publishedAt: publishedAt,
          location: {
            name: l.name,
            lat: typeof l.lat === 'number' ? l.lat : (l.lat?.toNumber ? l.lat.toNumber() : l.lat),
            lon: typeof l.lon === 'number' ? l.lon : (l.lon?.toNumber ? l.lon.toNumber() : l.lon)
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