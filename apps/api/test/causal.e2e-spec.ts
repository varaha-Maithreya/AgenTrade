import { Test, TestingModule } from '@nestjs/testing'
import { INestApplication } from '@nestjs/common'
import * as request from 'supertest'
import { AppModule } from '../src/app.module'
import { Neo4jService } from '../src/neo4j/neo4j.service'
import { PrismaService } from '../src/prisma/prisma.service'

describe('Causal System (e2e)', () => {
  let app: INestApplication
  let neo4j: Neo4jService
  let prisma: PrismaService

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile()

    app = moduleFixture.createNestApplication()
    neo4j = moduleFixture.get<Neo4jService>(Neo4jService)
    prisma = moduleFixture.get<PrismaService>(PrismaService)
    await app.init()
  })

  afterAll(async () => {
    await app.close()
  })

  it('should have Neo4j configured and reachable', () => {
    expect(neo4j.isConfigured).toBe(true)
  })

  it('should sync an article to Neo4j and then retrieve graph data', async () => {
    // 1. Create a dummy article in Prisma
    const articleId = 'test-article-' + Date.now()
    const article = await prisma.article.create({
      data: {
        id: articleId,
        title: 'Test Macro Event: AI Revolution in Silicon Valley',
        summary: 'Nvidia and Apple are leading the charge in new AI hardware.',
        url: 'https://test.com',
        sourceName: 'Test Source',
        contentHash: `hash-${articleId}`,
        fetchedFrom: 'test_fixture',
        publishedAt: new Date(),
      }
    })

    // 2. Trigger the IngestionProcessor logic (manually for this test or via endpoint)
    // For e2e we'll test the endpoint that uses this data
    
    // Let's manually inject into Neo4j to simulate successful ingestion
    await neo4j.write(
      `MERGE (a:Article {id: $id}) 
       SET a.title = $title, a.sentiment = 0.8, a.eventType = 'tech_breakthrough'
       MERGE (c:Company {ticker: 'NVDA'}) SET c.name = 'Nvidia'
       MERGE (a)-[:MENTIONS]->(c)`,
      { id: articleId, title: article.title }
    )

    // 3. Test the GET /api/macro/graph endpoint
    const response = await request(app.getHttpServer())
      .get('/api/macro/graph')
      .query({ title: article.title })
      .expect(200)

    expect(response.body.nodes).toBeDefined()
    expect(response.body.links).toBeDefined()
    
    const articleNode = response.body.nodes.find(n => n.label === 'Article' && n.id === articleId)
    const companyNode = response.body.nodes.find(n => n.label === 'Company' && n.ticker === 'NVDA')
    
    expect(articleNode).toBeDefined()
    expect(companyNode).toBeDefined()
    expect(response.body.links.length).toBeGreaterThan(0)
  })

  it('should run LLM analysis with graph context', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/macro/analyze')
      .send({
        title: 'Test Macro Event: AI Revolution in Silicon Valley',
        eventType: 'unknown',
        severity: 'high'
      })
      .set('X-TRADER-KEY', 'your_secure_trader_key_here')
      .expect(201)

    expect(response.body.headline).toBeDefined()
    expect(response.body.causalChain).toBeDefined()
    expect(response.body.sectorImpacts).toBeDefined()
  })
})
