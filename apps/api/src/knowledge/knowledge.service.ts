import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { Neo4jService } from '../neo4j/neo4j.service'

@Injectable()
export class KnowledgeService implements OnModuleInit {
  private readonly logger = new Logger(KnowledgeService.name)

  constructor(private neo4j: Neo4jService) {}

  async onModuleInit() {
    if (!this.neo4j.isConfigured) {
      this.logger.warn('Neo4j not configured — knowledge graph cache disabled')
      return
    }
    await this.createIndexes()
  }

  private async createIndexes() {
    const queries = [
      'CREATE CONSTRAINT ticker_symbol IF NOT EXISTS FOR (t:Ticker) REQUIRE t.symbol IS UNIQUE',
      'CREATE CONSTRAINT news_article_id IF NOT EXISTS FOR (n:NewsArticle) REQUIRE n.id IS UNIQUE',
      'CREATE CONSTRAINT signal_id IF NOT EXISTS FOR (s:Signal) REQUIRE s.id IS UNIQUE',
      'CREATE INDEX ticker_lastUpdated IF NOT EXISTS FOR (t:Ticker) ON (t.lastUpdated)',
      'CREATE INDEX price_date IF NOT EXISTS FOR (p:PriceSnapshot) ON (p.date)',
      'CREATE INDEX fmp_ticker_endpoint IF NOT EXISTS FOR (f:FmpData) ON (f.ticker, f.endpoint)',
      'CREATE INDEX analysis_ticker_type IF NOT EXISTS FOR (a:Analysis) ON (a.ticker, a.type)',
      'CREATE INDEX news_publishedAt IF NOT EXISTS FOR (n:NewsArticle) ON (n.publishedAt)',
      'CREATE INDEX news_contentHash IF NOT EXISTS FOR (n:NewsArticle) ON (n.contentHash)',
    ]
    for (const q of queries) {
      try {
        await this.neo4j.write(q)
      } catch (err: any) {
        this.logger.warn(`Index creation skipped: ${err.message}`)
      }
    }
    this.logger.log('Knowledge graph indexes initialized')
  }

  // ---------------------------------------------------------------------------
  // FMP Data Cache
  // ---------------------------------------------------------------------------

  async getCachedFmpData(ticker: string, endpoint: string, maxAgeMinutes: number): Promise<any | null> {
    if (!this.neo4j.isConfigured) return null
    const cutoff = new Date(Date.now() - maxAgeMinutes * 60_000).toISOString()
    const result = await this.neo4j.read(
      `MATCH (t:Ticker {symbol: $ticker})-[:HAS_FMP_DATA]->(f:FmpData {endpoint: $endpoint})
       WHERE f.fetchedAt >= $cutoff
       RETURN f.data AS data, f.fetchedAt AS fetchedAt
       ORDER BY f.fetchedAt DESC
       LIMIT 1`,
      { ticker: ticker.toUpperCase(), endpoint, cutoff },
    )
    if (result.records.length === 0) return null
    const raw = result.records[0].get('data')
    try {
      return JSON.parse(raw)
    } catch {
      return raw
    }
  }

  async cacheFmpData(ticker: string, endpoint: string, data: any): Promise<void> {
    if (!this.neo4j.isConfigured) return
    const symbol = ticker.toUpperCase()
    await this.neo4j.write(
      `MERGE (t:Ticker {symbol: $symbol})
       ON CREATE SET t.lastUpdated = $now
       ON MATCH SET t.lastUpdated = $now
       MERGE (t)-[:HAS_FMP_DATA]->(f:FmpData {ticker: $symbol, endpoint: $endpoint})
       SET f.data = $data, f.fetchedAt = $now`,
      { symbol, endpoint, data: JSON.stringify(data), now: new Date().toISOString() },
    )
  }

  // ---------------------------------------------------------------------------
  // Analysis Cache
  // ---------------------------------------------------------------------------

  async getCachedAnalysis(ticker: string, type: string, maxAgeMinutes: number): Promise<any | null> {
    if (!this.neo4j.isConfigured) return null
    const cutoff = new Date(Date.now() - maxAgeMinutes * 60_000).toISOString()
    const result = await this.neo4j.read(
      `MATCH (t:Ticker {symbol: $ticker})-[:HAS_ANALYSIS]->(a:Analysis {type: $type})
       WHERE a.computedAt >= $cutoff
       RETURN a.data AS data, a.computedAt AS computedAt
       ORDER BY a.computedAt DESC
       LIMIT 1`,
      { ticker: ticker.toUpperCase(), type, cutoff },
    )
    if (result.records.length === 0) return null
    const raw = result.records[0].get('data')
    try {
      return JSON.parse(raw)
    } catch {
      return raw
    }
  }

  async cacheAnalysis(ticker: string, type: string, data: any): Promise<void> {
    if (!this.neo4j.isConfigured) return
    const symbol = ticker.toUpperCase()
    await this.neo4j.write(
      `MERGE (t:Ticker {symbol: $symbol})
       ON CREATE SET t.lastUpdated = $now
       ON MATCH SET t.lastUpdated = $now
       MERGE (t)-[:HAS_ANALYSIS]->(a:Analysis {ticker: $symbol, type: $type})
       SET a.data = $data, a.computedAt = $now`,
      { symbol, type, data: JSON.stringify(data), now: new Date().toISOString() },
    )
  }

  // ---------------------------------------------------------------------------
  // News Cache
  // ---------------------------------------------------------------------------

  async getCachedNews(ticker: string, maxAgeMinutes: number): Promise<any[]> {
    if (!this.neo4j.isConfigured) return []
    const cutoff = new Date(Date.now() - maxAgeMinutes * 60_000).toISOString()
    const result = await this.neo4j.read(
      `MATCH (t:Ticker {symbol: $ticker})-[:MENTIONED_IN]->(n:NewsArticle)
       WHERE n.publishedAt >= $cutoff
       RETURN n.id AS id, n.title AS title, n.summary AS summary,
              n.source AS source, n.publishedAt AS publishedAt,
              n.sentiment AS sentiment
       ORDER BY n.publishedAt DESC`,
      { ticker: ticker.toUpperCase(), cutoff },
    )
    return result.records.map(r => ({
      id: r.get('id'),
      title: r.get('title'),
      summary: r.get('summary'),
      source: r.get('source'),
      publishedAt: r.get('publishedAt'),
      sentiment: r.get('sentiment'),
    }))
  }

  async cacheNewsArticles(ticker: string, articles: Array<{
    id: string
    title: string
    summary?: string
    source?: string
    publishedAt: string
    sentiment?: string
    contentHash?: string
  }>): Promise<void> {
    if (!this.neo4j.isConfigured || articles.length === 0) return
    const symbol = ticker.toUpperCase()
    await this.neo4j.write(
      `MERGE (t:Ticker {symbol: $symbol})
       ON CREATE SET t.lastUpdated = $now
       ON MATCH SET t.lastUpdated = $now
       WITH t
       UNWIND $articles AS art
       MERGE (n:NewsArticle {id: art.id})
       SET n.title       = art.title,
           n.summary     = art.summary,
           n.source      = art.source,
           n.publishedAt = art.publishedAt,
           n.sentiment   = art.sentiment,
           n.contentHash = art.contentHash
       MERGE (t)-[:MENTIONED_IN]->(n)
       MERGE (n)-[:IMPACTS]->(t)`,
      { symbol, articles, now: new Date().toISOString() },
    )
  }

  // ---------------------------------------------------------------------------
  // Price Snapshots
  // ---------------------------------------------------------------------------

  async cachePriceSnapshots(ticker: string, prices: Array<{
    date: string
    open: number
    high: number
    low: number
    close: number
    volume: number
    source?: string
  }>): Promise<void> {
    if (!this.neo4j.isConfigured || prices.length === 0) return
    const symbol = ticker.toUpperCase()
    await this.neo4j.write(
      `MERGE (t:Ticker {symbol: $symbol})
       ON CREATE SET t.lastUpdated = $now
       ON MATCH SET t.lastUpdated = $now
       WITH t
       UNWIND $prices AS p
       MERGE (t)-[:HAS_PRICE]->(ps:PriceSnapshot {date: p.date, ticker: $symbol})
       SET ps.open   = p.open,
           ps.high   = p.high,
           ps.low    = p.low,
           ps.close  = p.close,
           ps.volume = p.volume,
           ps.source = p.source`,
      { symbol, prices, now: new Date().toISOString() },
    )
  }

  // ---------------------------------------------------------------------------
  // Signals
  // ---------------------------------------------------------------------------

  async cacheSignal(ticker: string, signal: {
    id: string
    score: number
    label: string
  }): Promise<void> {
    if (!this.neo4j.isConfigured) return
    const symbol = ticker.toUpperCase()
    await this.neo4j.write(
      `MERGE (t:Ticker {symbol: $symbol})
       ON CREATE SET t.lastUpdated = $now
       ON MATCH SET t.lastUpdated = $now
       MERGE (s:Signal {id: $id})
       SET s.score = $score, s.label = $label, s.generatedAt = $now
       MERGE (t)-[:HAS_SIGNAL]->(s)`,
      { symbol, id: signal.id, score: signal.score, label: signal.label, now: new Date().toISOString() },
    )
  }

  // ---------------------------------------------------------------------------
  // Peer / Related Tickers
  // ---------------------------------------------------------------------------

  async getRelatedTickers(ticker: string): Promise<string[]> {
    if (!this.neo4j.isConfigured) return []
    const result = await this.neo4j.read(
      `MATCH (t:Ticker {symbol: $ticker})-[:PEER_OF]-(peer:Ticker)
       RETURN peer.symbol AS symbol`,
      { ticker: ticker.toUpperCase() },
    )
    return result.records.map(r => r.get('symbol'))
  }

  async cacheRelatedTickers(ticker: string, peers: string[]): Promise<void> {
    if (!this.neo4j.isConfigured || peers.length === 0) return
    const symbol = ticker.toUpperCase()
    await this.neo4j.write(
      `MERGE (t:Ticker {symbol: $symbol})
       ON CREATE SET t.lastUpdated = $now
       ON MATCH SET t.lastUpdated = $now
       WITH t
       UNWIND $peers AS peerSymbol
       MERGE (p:Ticker {symbol: peerSymbol})
       ON CREATE SET p.lastUpdated = $now
       MERGE (t)-[:PEER_OF]->(p)`,
      { symbol, peers: peers.map(p => p.toUpperCase()), now: new Date().toISOString() },
    )
  }

  // ---------------------------------------------------------------------------
  // RAG Context: getTickerContext
  // ---------------------------------------------------------------------------

  async getTickerContext(ticker: string): Promise<{
    ticker: string
    peers: string[]
    recentPrices: any[]
    recentNews: any[]
    analyses: any[]
    signals: any[]
    fmpData: any[]
  }> {
    const symbol = ticker.toUpperCase()
    if (!this.neo4j.isConfigured) {
      return { ticker: symbol, peers: [], recentPrices: [], recentNews: [], analyses: [], signals: [], fmpData: [] }
    }

    const result = await this.neo4j.read(
      `MATCH (t:Ticker {symbol: $symbol})
       OPTIONAL MATCH (t)-[:HAS_PRICE]->(p:PriceSnapshot)
       WITH t, p ORDER BY p.date DESC LIMIT 30
       WITH t, collect(p {.date, .open, .high, .low, .close, .volume}) AS prices

       OPTIONAL MATCH (t)-[:MENTIONED_IN]->(n:NewsArticle)
       WITH t, prices, n ORDER BY n.publishedAt DESC LIMIT 20
       WITH t, prices, collect(n {.id, .title, .summary, .source, .publishedAt, .sentiment}) AS news

       OPTIONAL MATCH (t)-[:HAS_ANALYSIS]->(a:Analysis)
       WITH t, prices, news, a ORDER BY a.computedAt DESC LIMIT 10
       WITH t, prices, news, collect(a {.type, .computedAt, .data}) AS analyses

       OPTIONAL MATCH (t)-[:HAS_SIGNAL]->(s:Signal)
       WITH t, prices, news, analyses, s ORDER BY s.generatedAt DESC LIMIT 10
       WITH t, prices, news, analyses, collect(s {.id, .score, .label, .generatedAt}) AS signals

       OPTIONAL MATCH (t)-[:HAS_FMP_DATA]->(f:FmpData)
       WITH t, prices, news, analyses, signals, f ORDER BY f.fetchedAt DESC LIMIT 10
       WITH t, prices, news, analyses, signals, collect(f {.endpoint, .fetchedAt, .data}) AS fmpData

       OPTIONAL MATCH (t)-[:PEER_OF]-(peer:Ticker)
       WITH t, prices, news, analyses, signals, fmpData, collect(DISTINCT peer.symbol) AS peers

       RETURN prices, news, analyses, signals, fmpData, peers`,
      { symbol },
    )

    if (result.records.length === 0) {
      return { ticker: symbol, peers: [], recentPrices: [], recentNews: [], analyses: [], signals: [], fmpData: [] }
    }

    const rec = result.records[0]
    const analyses = (rec.get('analyses') as any[]).map(a => {
      let parsed = a.data
      try { parsed = JSON.parse(a.data) } catch {}
      return { type: a.type, computedAt: a.computedAt, data: parsed }
    })
    const fmpData = (rec.get('fmpData') as any[]).map(f => {
      let parsed = f.data
      try { parsed = JSON.parse(f.data) } catch {}
      return { endpoint: f.endpoint, fetchedAt: f.fetchedAt, data: parsed }
    })

    return {
      ticker: symbol,
      peers: rec.get('peers') as string[],
      recentPrices: rec.get('prices') as any[],
      recentNews: rec.get('news') as any[],
      analyses,
      signals: rec.get('signals') as any[],
      fmpData,
    }
  }

  // ---------------------------------------------------------------------------
  // Full-text search across news
  // ---------------------------------------------------------------------------

  async searchKnowledge(query: string): Promise<any[]> {
    if (!this.neo4j.isConfigured) return []

    // Use CONTAINS for simple substring search on title and summary
    const result = await this.neo4j.read(
      `MATCH (n:NewsArticle)
       WHERE toLower(n.title) CONTAINS toLower($query)
          OR toLower(n.summary) CONTAINS toLower($query)
       OPTIONAL MATCH (n)-[:IMPACTS]->(t:Ticker)
       RETURN n.id AS id, n.title AS title, n.summary AS summary,
              n.source AS source, n.publishedAt AS publishedAt,
              n.sentiment AS sentiment,
              collect(DISTINCT t.symbol) AS tickers
       ORDER BY n.publishedAt DESC
       LIMIT 50`,
      { query },
    )
    return result.records.map(r => ({
      id: r.get('id'),
      title: r.get('title'),
      summary: r.get('summary'),
      source: r.get('source'),
      publishedAt: r.get('publishedAt'),
      sentiment: r.get('sentiment'),
      tickers: r.get('tickers'),
    }))
  }

  // ---------------------------------------------------------------------------
  // Stats
  // ---------------------------------------------------------------------------

  async getStats(): Promise<Record<string, number>> {
    if (!this.neo4j.isConfigured) {
      return { tickers: 0, prices: 0, news: 0, analyses: 0, fmpData: 0, signals: 0, relationships: 0 }
    }
    const result = await this.neo4j.read(
      `MATCH (t:Ticker) WITH count(t) AS tickers
       MATCH (p:PriceSnapshot) WITH tickers, count(p) AS prices
       MATCH (n:NewsArticle) WITH tickers, prices, count(n) AS news
       OPTIONAL MATCH (a:Analysis) WITH tickers, prices, news, count(a) AS analyses
       OPTIONAL MATCH (f:FmpData) WITH tickers, prices, news, analyses, count(f) AS fmpData
       OPTIONAL MATCH (s:Signal) WITH tickers, prices, news, analyses, fmpData, count(s) AS signals
       OPTIONAL MATCH ()-[r]->() WITH tickers, prices, news, analyses, fmpData, signals, count(r) AS relationships
       RETURN tickers, prices, news, analyses, fmpData, signals, relationships`,
    )
    if (result.records.length === 0) {
      return { tickers: 0, prices: 0, news: 0, analyses: 0, fmpData: 0, signals: 0, relationships: 0 }
    }
    const r = result.records[0]
    const toNum = (v: any) => (typeof v === 'object' && v?.toNumber ? v.toNumber() : Number(v) || 0)
    return {
      tickers: toNum(r.get('tickers')),
      prices: toNum(r.get('prices')),
      news: toNum(r.get('news')),
      analyses: toNum(r.get('analyses')),
      fmpData: toNum(r.get('fmpData')),
      signals: toNum(r.get('signals')),
      relationships: toNum(r.get('relationships')),
    }
  }
}
