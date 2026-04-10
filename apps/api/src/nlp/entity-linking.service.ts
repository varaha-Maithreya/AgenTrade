import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Entity Linking Service — links named entities in articles to companies,
 * people, sectors, events, and products using keyword matching against
 * known entities in the database.
 */

export interface EntityLinkResult {
  id: string
  articleId: string
  entityType: string
  entityName: string
  entityId: string | null
  confidence: number
  position: number
  length: number
  createdAt: Date
}

export interface EntityGraph {
  ticker: string
  companyName: string
  sector: string
  relatedArticles: { id: string; title: string; publishedAt: Date }[]
  keyPeople: { name: string; role: string }[]
  relatedEvents: { type: string; name: string; date: Date }[]
  relatedProducts: { name: string }[]
  relatedSectors: string[]
  totalEntityLinks: number
}

interface KnownCompany {
  ticker: string
  name: string
  sectorId: string
  sectorName?: string
}

interface KnownEvent {
  keywords: string[]
  type: string
}

@Injectable()
export class EntityLinkingService {
  private readonly logger = new Logger(EntityLinkingService.name)

  private knownCompanies: KnownCompany[] = []
  private knownEvents: KnownEvent[] = [
    { keywords: ['merger', 'acquisition', 'acquire', 'buyout', 'takeover'], type: 'merger_acquisition' },
    { keywords: ['earnings', 'quarterly report', 'q1', 'q2', 'q3', 'q4', 'eps beat', 'eps miss'], type: 'earnings' },
    { keywords: ['layoff', 'layoffs', 'restructuring', 'downsizing'], type: 'restructuring' },
    { keywords: ['ipo', 'initial public offering', 'go public', 'listing'], type: 'ipo' },
    { keywords: ['dividend', 'dividend increase', 'dividend cut', 'special dividend'], type: 'dividend' },
    { keywords: ['stock split', 'split', 'reverse split'], type: 'stock_split' },
    { keywords: ['ceo resign', 'ceo fired', 'ceo steps down', 'new ceo', 'appointed ceo'], type: 'leadership_change' },
    { keywords: ['guidance', 'raised guidance', 'lowered guidance', 'outlook'], type: 'guidance' },
    { keywords: ['fed rate', 'interest rate', 'rate hike', 'rate cut', 'fomc'], type: 'monetary_policy' },
    { keywords: ['sanction', 'tariff', 'trade war', 'trade deal'], type: 'geopolitical' },
  ]

  private knownProducts: { keywords: string[]; name: string }[] = [
    { keywords: ['iphone', 'ipad', 'macbook', 'airpods', 'apple watch'], name: 'Apple Products' },
    { keywords: ['geforce', 'rtx', 'cuda', 'h100', 'a100', 'blackwell'], name: 'Nvidia GPUs' },
    { keywords: ['azure', 'office 365', 'xbox', 'surface', 'windows'], name: 'Microsoft Products' },
    { keywords: ['aws', 'ec2', 's3', 'lambda', 'dynamodb'], name: 'AWS Services' },
    { keywords: ['tesla model', 'cybertruck', 'model 3', 'model y', 'model s'], name: 'Tesla Vehicles' },
    { keywords: ['semiconductor', 'chip', 'gpu', 'cpu', 'ai accelerator'], name: 'Semiconductors' },
    { keywords: ['cloud computing', 'cloud infrastructure', 'saas', 'paas', 'iaas'], name: 'Cloud Services' },
  ]

  constructor(private prisma: PrismaService) {}

  /**
   * Load known companies from the database for entity matching.
   */
  private async loadKnownCompanies(): Promise<void> {
    const companies = await this.prisma.company.findMany({
      include: { sector: true },
    })
    this.knownCompanies = companies.map((c) => ({
      ticker: c.ticker,
      name: c.name,
      sectorId: c.sectorId,
      sectorName: c.sector.name,
    }))
  }

  /**
   * Link entities for a single article.
   * Returns the number of entities linked.
   */
  async linkEntities(articleId: string): Promise<number> {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
    })

    if (!article) {
      this.logger.warn(`Article not found: ${articleId}`)
      return 0
    }

    const text = `${article.title} ${article.summary || ''}`.toLowerCase()

    await this.prisma.entityLink.deleteMany({
      where: { articleId },
    })

    const links: {
      articleId: string
      entityType: string
      entityName: string
      entityId: string | null
      confidence: number
      position: number
      length: number
    }[] = []

    const companyLinks = this.extractCompanies(text)
    links.push(...companyLinks)

    const sectorLinks = this.extractSectors(text)
    links.push(...sectorLinks)

    const eventLinks = this.extractEvents(text)
    links.push(...eventLinks)

    const productLinks = this.extractProducts(text)
    links.push(...productLinks)

    const peopleLinks = this.extractPeople(text)
    links.push(...peopleLinks)

    if (links.length === 0) {
      return 0
    }

    await this.prisma.entityLink.createMany({
      data: links,
    })

    this.logger.log(`Linked ${links.length} entities for article ${articleId}`)
    return links.length
  }

  /**
   * Batch process entity linking for multiple articles.
   * Returns the total number of entities linked.
   */
  async linkEntitiesBatch(articleIds: string[]): Promise<number> {
    if (this.knownCompanies.length === 0) {
      await this.loadKnownCompanies()
    }

    let total = 0
    const concurrency = 5
    const batches: string[][] = []

    for (let i = 0; i < articleIds.length; i += concurrency) {
      batches.push(articleIds.slice(i, i + concurrency))
    }

    for (const batch of batches) {
      const results = await Promise.allSettled(
        batch.map(async (id) => {
          try {
            return await this.linkEntities(id)
          } catch (err: any) {
            this.logger.error(`Failed to link entities for article ${id}: ${err.message}`)
            return 0
          }
        }),
      )

      for (const result of results) {
        if (result.status === 'fulfilled') {
          total += result.value
        }
      }
    }

    this.logger.log(`Batch entity linking complete: ${total} entities linked across ${articleIds.length} articles`)
    return total
  }

  /**
   * Get the entity graph for a company ticker.
   * Returns all entities related to a company.
   */
  async getEntityGraph(ticker: string): Promise<EntityGraph> {
    const company = await this.prisma.company.findUnique({
      where: { ticker },
      include: { sector: true },
    })

    if (!company) {
      throw new Error(`Company not found: ${ticker}`)
    }

    const articleLinks = await this.prisma.entityLink.findMany({
      where: { entityId: ticker },
      include: {
        article: {
          select: {
            id: true,
            title: true,
            publishedAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })

    const relatedArticles = articleLinks
      .filter((l) => l.article)
      .map((l) => ({
        id: l.article.id,
        title: l.article.title,
        publishedAt: l.article.publishedAt,
      }))

    const peopleLinks = await this.prisma.entityLink.findMany({
      where: { entityType: 'person', articleId: { in: articleLinks.map((l) => l.articleId) } },
      select: { entityName: true },
      distinct: ['entityName'],
    })

    const keyPeople = peopleLinks.map((l) => ({
      name: l.entityName,
      role: 'mentioned',
    }))

    const eventLinks = await this.prisma.entityLink.findMany({
      where: { entityType: 'event', articleId: { in: articleLinks.map((l) => l.articleId) } },
      select: { entityName: true, createdAt: true },
    })

    const relatedEvents = eventLinks.map((l) => ({
      type: l.entityName,
      name: l.entityName,
      date: l.createdAt,
    }))

    const productLinks = await this.prisma.entityLink.findMany({
      where: { entityType: 'product', articleId: { in: articleLinks.map((l) => l.articleId) } },
      select: { entityName: true },
      distinct: ['entityName'],
    })

    const relatedProducts = productLinks.map((l) => ({ name: l.entityName }))

    const sectorLinks = await this.prisma.entityLink.findMany({
      where: { entityType: 'sector', articleId: { in: articleLinks.map((l) => l.articleId) } },
      select: { entityName: true },
      distinct: ['entityName'],
    })

    const relatedSectors = [...new Set(sectorLinks.map((l) => l.entityName))]

    const totalEntityLinks = await this.prisma.entityLink.count({
      where: { entityId: ticker },
    })

    return {
      ticker,
      companyName: company.name,
      sector: company.sector.name,
      relatedArticles,
      keyPeople,
      relatedEvents,
      relatedProducts,
      relatedSectors,
      totalEntityLinks,
    }
  }

  /**
   * Extract company entities from text using keyword matching.
   */
  private extractCompanies(text: string): Omit<EntityLinkResult, 'id' | 'createdAt'>[] {
    const links: Omit<EntityLinkResult, 'id' | 'createdAt'>[] = []

    for (const company of this.knownCompanies) {
      const nameLower = company.name.toLowerCase()
      const tickerLower = company.ticker.toLowerCase()

      const namePos = text.indexOf(nameLower)
      const tickerPos = text.indexOf(tickerLower)

      if (namePos !== -1) {
        links.push({
          articleId: '',
          entityType: 'company',
          entityName: company.name,
          entityId: company.ticker,
          confidence: 0.95,
          position: namePos,
          length: nameLower.length,
        })
      } else if (tickerPos !== -1) {
        links.push({
          articleId: '',
          entityType: 'company',
          entityName: company.ticker,
          entityId: company.ticker,
          confidence: 0.85,
          position: tickerPos,
          length: tickerLower.length,
        })
      }
    }

    return links
  }

  /**
   * Extract sector entities from text.
   */
  private extractSectors(text: string): Omit<EntityLinkResult, 'id' | 'createdAt'>[] {
    const sectors = [
      'technology', 'healthcare', 'financials', 'energy', 'consumer discretionary',
      'consumer staples', 'industrials', 'materials', 'real estate', 'utilities',
      'communication services', 'semiconductor', 'biotech', 'pharmaceutical',
      'banking', 'insurance', 'retail', 'automotive', 'aerospace', 'defense',
      'telecom', 'media', 'entertainment', 'food', 'beverage',
    ]

    const links: Omit<EntityLinkResult, 'id' | 'createdAt'>[] = []

    for (const sector of sectors) {
      const sectorLower = sector.toLowerCase()
      const pos = text.indexOf(sectorLower)
      if (pos !== -1) {
        links.push({
          articleId: '',
          entityType: 'sector',
          entityName: sector,
          entityId: sectorLower.replace(/\s+/g, '_'),
          confidence: 0.8,
          position: pos,
          length: sectorLower.length,
        })
      }
    }

    return links
  }

  /**
   * Extract event entities from text.
   */
  private extractEvents(text: string): Omit<EntityLinkResult, 'id' | 'createdAt'>[] {
    const links: Omit<EntityLinkResult, 'id' | 'createdAt'>[] = []

    for (const event of this.knownEvents) {
      for (const keyword of event.keywords) {
        const kwLower = keyword.toLowerCase()
        const pos = text.indexOf(kwLower)
        if (pos !== -1) {
          links.push({
            articleId: '',
            entityType: 'event',
            entityName: event.type,
            entityId: null,
            confidence: 0.75,
            position: pos,
            length: kwLower.length,
          })
          break
        }
      }
    }

    return links
  }

  /**
   * Extract product entities from text.
   */
  private extractProducts(text: string): Omit<EntityLinkResult, 'id' | 'createdAt'>[] {
    const links: Omit<EntityLinkResult, 'id' | 'createdAt'>[] = []

    for (const product of this.knownProducts) {
      for (const keyword of product.keywords) {
        const kwLower = keyword.toLowerCase()
        const pos = text.indexOf(kwLower)
        if (pos !== -1) {
          links.push({
            articleId: '',
            entityType: 'product',
            entityName: product.name,
            entityId: null,
            confidence: 0.7,
            position: pos,
            length: kwLower.length,
          })
          break
        }
      }
    }

    return links
  }

  /**
   * Extract people entities (CEO names, executives) from text.
   */
  private extractPeople(text: string): Omit<EntityLinkResult, 'id' | 'createdAt'>[] {
    const links: Omit<EntityLinkResult, 'id' | 'createdAt'>[] = []

    const knownPeople = [
      { name: 'tim cook', role: 'CEO of Apple' },
      { name: 'elon musk', role: 'CEO of Tesla' },
      { name: 'jensen huang', role: 'CEO of Nvidia' },
      { name: 'satya nadella', role: 'CEO of Microsoft' },
      { name: 'andy jassy', role: 'CEO of Amazon' },
      { name: 'sundar pichai', role: 'CEO of Google' },
      { name: 'mark zuckerberg', role: 'CEO of Meta' },
      { name: 'jamie dimon', role: 'CEO of JPMorgan' },
      { name: 'warren buffett', role: 'CEO of Berkshire Hathaway' },
      { name: 'larry fink', role: 'CEO of BlackRock' },
      { name: 'mary barra', role: 'CEO of GM' },
      { name: 'brian moynihan', role: 'CEO of Bank of America' },
      { name: 'dave solomon', role: 'CEO of FedEx' },
      { name: 'bob iger', role: 'CEO of Disney' },
      { name: 'howard schultz', role: 'Former CEO of Starbucks' },
    ]

    for (const person of knownPeople) {
      const nameLower = person.name.toLowerCase()
      const pos = text.indexOf(nameLower)
      if (pos !== -1) {
        links.push({
          articleId: '',
          entityType: 'person',
          entityName: person.name,
          entityId: null,
          confidence: 0.9,
          position: pos,
          length: nameLower.length,
        })
      }
    }

    const titlePatterns = ['ceo', 'cfo', 'cto', 'coo', 'chief executive', 'chief financial', 'chief technology', 'president', 'chairman', 'founder']
    for (const title of titlePatterns) {
      const titleLower = title.toLowerCase()
      const pos = text.indexOf(titleLower)
      if (pos !== -1) {
        const contextStart = Math.max(0, pos - 30)
        const contextEnd = Math.min(text.length, pos + titleLower.length + 30)
        const context = text.substring(contextStart, contextEnd)

        const nameMatch = context.match(/([a-z][a-z]+ [a-z][a-z]+)/)
        if (nameMatch) {
          links.push({
            articleId: '',
            entityType: 'person',
            entityName: nameMatch[1],
            entityId: null,
            confidence: 0.6,
            position: contextStart + nameMatch.index!,
            length: nameMatch[1].length,
          })
        }
      }
    }

    return links
  }

  /**
   * Cron job: link entities on new articles every 30 minutes.
   */
  @Cron('*/30 * * * *')
  async scheduledEntityLinking() {
    this.logger.log('Starting scheduled entity linking...')

    if (this.knownCompanies.length === 0) {
      await this.loadKnownCompanies()
    }

    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)

    const articlesWithoutEntities = await this.prisma.article.findMany({
      where: {
        fetchedAt: {
          lte: fiveMinutesAgo,
        },
        entityLinks: {
          none: {},
        },
      },
      take: 30,
      orderBy: {
        fetchedAt: 'asc',
      },
    })

    if (articlesWithoutEntities.length === 0) {
      this.logger.log('No new articles to link entities for')
      return
    }

    this.logger.log(`Found ${articlesWithoutEntities.length} articles to link entities for`)

    const articleIds = articlesWithoutEntities.map((a) => a.id)
    await this.linkEntitiesBatch(articleIds)

    this.logger.log('Scheduled entity linking complete')
  }
}
