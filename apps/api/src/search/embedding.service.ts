import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { GeminiService } from '../llm/gemini.service'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name)
  private isAvailable = true
  private isIndexing = false

  constructor(
    private gemini: GeminiService,
    private prisma: PrismaService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async indexUnindexedArticles() {
    if (this.isIndexing) return
    this.isIndexing = true

    try {
      const unindexed = await this.prisma.article.findMany({
        where: {
          embeddings: { is: null },
          isProcessed: true,
        },
        take: 20,
        select: { id: true, title: true, summary: true },
      })

      if (unindexed.length === 0) {
        this.isIndexing = false
        return
      }

      this.logger.log(`Background indexing ${unindexed.length} articles...`)

      for (const art of unindexed) {
        const text = `${art.title}. ${art.summary ?? ''}`.slice(0, 5000)
        const vector = await this.generateEmbedding(text)
        
        if (vector.length > 0) {
          await this.prisma.articleEmbedding.upsert({
            where: { articleId: art.id },
            create: {
              articleId: art.id,
              embedding: JSON.stringify(vector),
              model: 'text-embedding-004',
            },
            update: {
              embedding: JSON.stringify(vector),
              indexedAt: new Date(),
            },
          })
        }
      }
      this.logger.log(`Successfully indexed ${unindexed.length} articles`)
    } catch (err: any) {
      this.logger.error(`Background indexing failed: ${err.message}`)
    } finally {
      this.isIndexing = false
    }
  }

  async generateEmbedding(text: string): Promise<number[]> {
    if (!this.isAvailable) {
      this.logger.warn('Gemini unavailable, returning empty embedding')
      return []
    }

    try {
      const embedding = await this.gemini.embed(text)
      this.isAvailable = !!embedding.length
      return embedding
    } catch (err: any) {
      this.logger.error(`Embedding generation failed: ${err.message}`)
      this.isAvailable = false
      return []
    }
  }

  async generateBatchEmbeddings(texts: string[]): Promise<number[][]> {
    if (!texts.length) return []
    if (!this.isAvailable) {
      this.logger.warn('Gemini unavailable, returning empty batch embeddings')
      return texts.map(() => [])
    }

    try {
      const embeddings = await this.gemini.embedBatch(texts)
      this.isAvailable = embeddings.every(e => e.length > 0)
      return embeddings
    } catch (err: any) {
      this.logger.error(`Batch embedding failed: ${err.message}`)
      this.isAvailable = false
      return texts.map(() => [])
    }
  }

  async checkAvailability(): Promise<boolean> {
    try {
      const test = await this.gemini.checkAvailability()
      this.isAvailable = test
      return test
    } catch {
      this.isAvailable = false
      return false
    }
  }

  getAvailability(): boolean {
    return this.isAvailable
  }
}
