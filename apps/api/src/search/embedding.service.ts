import { Injectable, Logger } from '@nestjs/common'
import { GeminiService } from '../llm/gemini.service'

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name)
  private isAvailable = true

  constructor(private gemini: GeminiService) {}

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
