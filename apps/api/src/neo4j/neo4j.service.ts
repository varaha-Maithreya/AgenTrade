import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import * as neo4j from 'neo4j-driver'

@Injectable()
export class Neo4jService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(Neo4jService.name)
  private driver: neo4j.Driver | null = null

  constructor(private configService: ConfigService) {}

  async onModuleInit() {
    const uri = this.configService.get<string>('NEO4J_URI')
    const user = this.configService.get<string>('NEO4J_USER')
    const password = this.configService.get<string>('NEO4J_PASSWORD')

    if (!uri || !user || !password) {
      this.logger.warn(`Neo4j credentials missing or incomplete. URI=${uri}, USER=${user}. Neo4j disabled.`)
      return
    }

    try {
      this.logger.log(`Attempting to connect to Neo4j at ${uri}...`)
      this.driver = neo4j.driver(uri, neo4j.auth.basic(user, password))
      const serverInfo = await this.driver.getServerInfo()
      this.logger.log(`Successfully connected to Neo4j Graph DB: ${serverInfo.address} [${serverInfo.agent}]`)
      
      await this.initSchema()
    } catch (err: any) {
      this.logger.error(`Failed to connect to Neo4j at ${uri}: ${err.message}`)
      this.driver = null
    }
  }

  async onModuleDestroy() {
    if (this.driver) {
      await this.driver.close()
    }
  }

  get isConfigured(): boolean {
    return this.driver !== null
  }

  async write(query: string, params: Record<string, any> = {}) {
    if (!this.driver) throw new Error('Neo4j is not configured')
    const session = this.driver.session()
    try {
      return await session.executeWrite(tx => tx.run(query, params))
    } finally {
      await session.close()
    }
  }

  async read(query: string, params: Record<string, any> = {}) {
    if (!this.driver) throw new Error('Neo4j is not configured')
    const session = this.driver.session()
    try {
      return await session.executeRead(tx => tx.run(query, params))
    } finally {
      await session.close()
    }
  }
  
  private async initSchema() {
    if (!this.driver) return
    this.logger.log('Initializing Neo4j schema constraints and indexes...')
    const queries = [
      'CREATE CONSTRAINT article_id IF NOT EXISTS FOR (a:Article) REQUIRE a.id IS UNIQUE',
      'CREATE CONSTRAINT location_name IF NOT EXISTS FOR (l:Location) REQUIRE l.name IS UNIQUE',
      'CREATE CONSTRAINT sector_slug IF NOT EXISTS FOR (s:Sector) REQUIRE s.slug IS UNIQUE',
      'CREATE CONSTRAINT company_ticker IF NOT EXISTS FOR (c:Company) REQUIRE c.ticker IS UNIQUE',
      'CREATE INDEX article_published IF NOT EXISTS FOR (a:Article) ON (a.publishedAt)'
    ]
    for (const query of queries) {
      await this.write(query)
    }
  }
}