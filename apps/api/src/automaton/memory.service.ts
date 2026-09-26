import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GeminiService } from '../llm/gemini.service';

@Injectable()
export class AutomatonMemoryService {
  private readonly logger = new Logger(AutomatonMemoryService.name);
  private static readonly MAX_MEMORIES_SCANNED = 500;

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService
  ) {}

  async savePostMortem(tradeId: string, agentId: string, context: string, transcript: string, outcome: string, lesson: string) {
    try {
      this.logger.log(`Saving post-mortem for agent ${agentId} on trade ${tradeId}`);

      const embeddingArray = await this.gemini.embed(lesson);
      const embedding = JSON.stringify(embeddingArray ?? []);

      await this.prisma.automatonMemory.create({
        data: {
          tradeId,
          agentId,
          context,
          transcript,
          outcome,
          lesson,
          embedding,
        },
      });
      return true;
    } catch (err: any) {
      this.logger.error(`Failed to save post-mortem: ${err.message}`);
      return false;
    }
  }

  async retrieveRelevantLessons(agentId: string, contextQuery: string): Promise<string> {
    try {
      const queryEmbedding = await this.gemini.embed(contextQuery);
      if (!queryEmbedding || queryEmbedding.length === 0) return '';

      // Fetch the agent's most recent memories. Similarity is computed in-process,
      // so cap the scan to keep retrieval cost bounded as memories accumulate.
      const memories = await this.prisma.automatonMemory.findMany({
        where: { agentId },
        orderBy: { createdAt: 'desc' },
        take: AutomatonMemoryService.MAX_MEMORIES_SCANNED,
        select: { lesson: true, embedding: true },
      });

      if (memories.length === 0) return '';

      // Simple cosine similarity (in a real system, you'd use a vector DB or pgvector)
      const scoredMemories = memories.map(mem => {
        let memVector: number[] = [];
        try {
          memVector = JSON.parse(mem.embedding);
        } catch {
          // Corrupt or legacy embedding: treat as dissimilar
        }
        const similarity = this.cosineSimilarity(queryEmbedding, memVector);
        return { lesson: mem.lesson, similarity };
      });

      scoredMemories.sort((a, b) => b.similarity - a.similarity);

      // Return top 3 lessons
      const topLessons = scoredMemories.slice(0, 3).filter(m => m.similarity > 0.7);

      return topLessons.map((m, i) => `${i + 1}. ${m.lesson}`).join('\n');
    } catch (err: any) {
      this.logger.error(`Failed to retrieve lessons: ${err.message}`);
      return '';
    }
  }

  private cosineSimilarity(vecA: number[], vecB: number[]) {
    if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}
