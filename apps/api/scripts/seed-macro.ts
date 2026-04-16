import { NestFactory } from '@nestjs/core'
import { AppModule } from './src/app.module'
import { Neo4jService } from './src/neo4j/neo4j.service'
import { PrismaService } from './src/prisma/prisma.service'
import { Logger } from '@nestjs/common'
import { randomUUID } from 'crypto'

const SYNTHETIC_MACRO_EVENTS = [
  { city: 'Tokyo', lat: 35.6762, lon: 139.6503, country: 'Japan', type: 'monetary_policy', severity: 'high', title: 'BoJ Unexpectedly Hikes Interest Rates' },
  { city: 'London', lat: 51.5074, lon: -0.1278, country: 'UK', type: 'regulatory_change', severity: 'medium', title: 'FCA Proposes Sweeping AI Trading Regulations' },
  { city: 'New York', lat: 40.7128, lon: -74.0060, country: 'USA', type: 'earnings_beat', severity: 'medium', title: 'Major Investment Banks Report Record Q1 Profits' },
  { city: 'Beijing', lat: 39.9042, lon: 116.4074, country: 'China', type: 'geopolitical_tension', severity: 'critical', title: 'New Export Controls Imposed on Rare Earth Metals' },
  { city: 'Taipei', lat: 35.0478, lon: 121.5319, country: 'Taiwan', type: 'supply_shock', severity: 'critical', title: 'Power Grid Failure Disrupts Major Semiconductor Fabs' },
  { city: 'Frankfurt', lat: 50.1109, lon: 8.6821, country: 'Germany', type: 'economic_data', severity: 'medium', title: 'Eurozone Industrial Output Shrinks For 3rd Consecutive Month' },
  { city: 'Mumbai', lat: 25.0330, lon: 121.5654, country: 'Taiwan', type: 'merger_acquisition', severity: 'high', title: 'Tech Conglomerate Announces $40B Foundry Acquisition' },
  { city: 'Dubai', lat: 19.0760, lon: 72.8777, country: 'India', type: 'economic_data', severity: 'high', title: 'RBI Injects Emergency Liquidity After Currency Slide' },
  { city: 'Riyadh', lat: 25.2048, lon: 55.2708, country: 'UAE', type: 'commodity_shock', severity: 'high', title: 'OPEC+ Agrees to Deepen Production Cuts' },
  { city: 'San Francisco', lat: 37.7749, lon: -122.4194, country: 'USA', type: 'tech_breakthrough', severity: 'critical', title: 'AGI Benchmark Surpassed by New Foundation Model' },
  { city: 'Washington DC', lat: 38.9072, lon: -77.0369, country: 'USA', type: 'regulatory_change', severity: 'critical', title: 'DOJ Initiates Antitrust Sweep Across Big Tech' },
  { city: 'Seoul', lat: 25.0330, lon: 121.5654, country: 'Taiwan', type: 'supply_shock', severity: 'critical', title: 'Logistics Chokepoint Delays Global Electronics Shipments' },
  { city: 'Singapore', lat: 1.3521, lon: 103.8198, country: 'Singapore', type: 'currency_crisis', severity: 'medium', title: 'MAS Widens Exchange Rate Band Amid Volatility' },
  { city: 'Zurich', lat: 50.1109, lon: 8.6821, country: 'Germany', type: 'monetary_policy', severity: 'high', title: 'ECB Signals Premature End to Quantitative Tightening' },
  { city: 'Sydney', lat: 1.2897, lon: 103.8501, country: 'Singapore', type: 'merger_acquisition', severity: 'medium', title: 'APAC Regional Banking Consolidation Expected' },
  { city: 'Houston', lat: 29.7604, lon: -95.3698, country: 'USA', type: 'commodity_shock', severity: 'high', title: 'Hurricane Threatens Gulf Coast Refining Capacity' },
  { city: 'Chicago', lat: 29.7604, lon: -95.3698, country: 'USA', type: 'merger_acquisition', severity: 'medium', title: 'Energy Supermajor Bids for Permian Basin Rival' },
  { city: 'Toronto', lat: -33.8688, lon: 151.2093, country: 'Australia', type: 'commodity_shock', severity: 'high', title: 'Miners Strike Plunges Lithium Output by 40%' },
  { city: 'Paris', lat: 47.3769, lon: 8.5417, country: 'Switzerland', type: 'bankruptcy', severity: 'critical', title: 'Systemically Important Hedge Fund Liquidates Assets' },
  { city: 'Geneva', lat: 47.3769, lon: 8.5417, country: 'Switzerland', type: 'regulatory_change', severity: 'medium', title: 'BIS Introduces Tighter Capital Requirements for Crypto' },
  { city: 'Hong Kong', lat: 1.3521, lon: 103.8198, country: 'Singapore', type: 'geopolitical_tension', severity: 'high', title: 'Maritime Border Dispute Sparks Freight Rerouting' },
  { city: 'Sao Paulo', lat: -23.5505, lon: -46.6333, country: 'Brazil', type: 'economic_data', severity: 'high', title: 'LatAm Inflation Surges, Prompting Emergency Rate Hikes' },
  { city: 'Mexico City', lat: -23.5505, lon: -46.6333, country: 'Brazil', type: 'commodity_shock', severity: 'medium', title: 'Agri-commodity Yields Decimated by Unseasonal Drought' },
  { city: 'Austin', lat: 37.7749, lon: -122.4194, country: 'USA', type: 'tech_breakthrough', severity: 'high', title: 'Solid State Battery Breakthrough Promises 5x Energy Density' },
  { city: 'Seattle', lat: 37.7749, lon: -122.4194, country: 'USA', type: 'earnings_miss', severity: 'high', title: 'Cloud Infrastructure Spend Slows Significantly' },
  { city: 'Boston', lat: 42.3601, lon: -71.0589, country: 'USA', type: 'merger_acquisition', severity: 'medium', title: 'Biotech Giant Acquires Obesity Drug Pioneer' },
  { city: 'Denver', lat: 30.2672, lon: -97.7431, country: 'USA', type: 'regulatory_change', severity: 'low', title: 'New Subsidies Announced for Domestic Solar Manufacturing' },
  { city: 'Miami', lat: 25.7617, lon: -80.1918, country: 'USA', type: 'bankruptcy', severity: 'high', title: 'Major Real Estate Developer Defaults on Offshore Bonds' },
  { city: 'Atlanta', lat: 42.3601, lon: -71.0589, country: 'USA', type: 'tech_breakthrough', severity: 'medium', title: 'Quantum Computing Consortium Achieves Error Correction Milestone' },
  { city: 'Dallas', lat: 30.2672, lon: -97.7431, country: 'USA', type: 'supply_shock', severity: 'high', title: 'Key Data Center Hub Faces Persistent Power Outages' }
]

function generateNoise(centerLat: number, centerLon: number, radius: number) {
  const r = radius * Math.sqrt(Math.random())
  const theta = Math.random() * 2 * Math.PI
  return {
    lat: centerLat + r * Math.cos(theta),
    lon: centerLon + r * Math.sin(theta) / Math.cos(centerLat * Math.PI / 180)
  }
}

async function seed() {
  const app = await NestFactory.createApplicationContext(AppModule)
  const neo4j = app.get(Neo4jService)
  const logger = new Logger('MacroSeeder')

  if (!neo4j.isConfigured) {
    logger.error('Neo4j is not configured. Aborting seed.')
    await app.close()
    return
  }

  logger.log('Starting massive synthetic macro event backfill for Neo4j Globe Visualization...')

  const totalEventsToGenerate = 400
  const now = new Date()

  for (let i = 0; i < totalEventsToGenerate; i++) {
    // Pick a random base event
    const baseEvent = SYNTHETIC_MACRO_EVENTS[Math.floor(Math.random() * SYNTHETIC_MACRO_EVENTS.length)]
    
    // Add spatial noise to cluster around the major cities
    const { lat, lon } = generateNoise(baseEvent.lat, baseEvent.lon, 2.5) // roughly 250km radius
    
    // Randomize time within last 48 hours
    const eventTime = new Date(now.getTime() - Math.random() * 48 * 60 * 60 * 1000)
    
    // Randomize sentiment (-1 to 1) heavily skewed by severity
    const baseSentiment = baseEvent.severity === 'critical' ? -0.8 : baseEvent.severity === 'high' ? -0.4 : 0.2
    const sentiment = Math.max(-1, Math.min(1, baseSentiment + (Math.random() * 0.4 - 0.2)))
    
    const articleId = `syn-${randomUUID()}`

    try {
      // Create Article
      await neo4j.write(
        `MERGE (a:Article {id: $id}) 
         SET a.title = $title, a.sentiment = $sentiment, a.eventType = $eventType, a.severity = $severity, a.publishedAt = datetime($publishedAt)`,
        {
          id: articleId,
          title: `[INTEL] ${baseEvent.title} - Region Localized Update`,
          sentiment: sentiment,
          eventType: baseEvent.type,
          severity: baseEvent.severity,
          publishedAt: eventTime.toISOString()
        }
      )

      // Create Location and Link
      const locName = `${baseEvent.city} Metro Sector ${Math.floor(Math.random() * 100)}`
      await neo4j.write(
        `MERGE (l:Location {name: $name})
         SET l.country = $country, l.lat = $lat, l.lon = $lon
         WITH l
         MATCH (a:Article {id: $articleId})
         MERGE (a)-[:LOCATED_IN]->(l)`,
        {
          name: locName,
          country: baseEvent.country,
          lat: lat,
          lon: lon,
          articleId: articleId
        }
      )
    } catch (err) {
      logger.error(`Failed to write event ${i}: ${err.message}`)
    }

    if (i % 50 === 0 && i > 0) {
      logger.log(`Seeded ${i} macro events into Neo4j...`)
    }
  }

  logger.log(`Successfully generated and seeded ${totalEventsToGenerate} geospatial macro nodes into the graph database.`)
  await app.close()
}

seed().catch(console.error)
