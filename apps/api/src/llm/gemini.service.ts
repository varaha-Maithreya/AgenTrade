import { Injectable, OnModuleInit, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'

/**
 * Gemini LLM Client — uses Google's Gemini Flash API (free tier).
 *
 * Replaces Ollama for all LLM operations:
 *   - Chat completions
 *   - Text generation
 *   - Embeddings (via Gemini's text-embedding model)
 *
 * Free tier: 15 RPM, 1M tokens/day (gemini-2.0-flash)
 * API key required: GEMINI_API_KEY
 */
@Injectable()
export class GeminiService implements OnModuleInit {
  private readonly logger = new Logger(GeminiService.name)
  private readonly apiKey: string
  private readonly model: string
  private readonly embeddingModel: string
  private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta'
  available = false

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get('GEMINI_API_KEY') || ''
    this.model = this.config.get('GEMINI_MODEL') || 'gemini-2.0-flash'
    this.embeddingModel =
      this.config.get('GEMINI_EMBEDDING_MODEL') || 'text-embedding-004'
  }

  async onModuleInit() {
    if (!this.apiKey) {
      this.logger.warn('GEMINI_API_KEY not set — LLM features disabled')
      return
    }
    try {
      await this.checkAvailability()
      this.logger.log(`Gemini service available (model: ${this.model})`)
    } catch {
      this.logger.warn('Gemini API unreachable — LLM features disabled')
    }
  }

  async checkAvailability(): Promise<boolean> {
    if (!this.apiKey) return false
    try {
      await axios.get(`${this.baseUrl}/models?key=${this.apiKey}`, {
        timeout: 10000,
      })
      this.available = true
      return true
    } catch {
      this.available = false
      return false
    }
  }

  // ── Chat Completions ──

  /**
   * Send a multi-turn chat conversation to Gemini.
   * Messages follow OpenAI format: [{ role: 'user'|'assistant'|'system', content }]
   */
  async chat(
    messages: { role: string; content: string }[],
    options?: { temperature?: number; maxTokens?: number },
  ): Promise<string> {
    if (!this.apiKey) return this.unavailableMessage()

    try {
      // Gemini uses a single "contents" array with "role" = "user" or "model"
      const contents = messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }))

      // System instruction goes separately
      const systemMsg = messages.find((m) => m.role === 'system')
      const body: any = {
        contents,
        generationConfig: {
          temperature: options?.temperature ?? 0.7,
          maxOutputTokens: options?.maxTokens ?? 4096,
        },
      }

      if (systemMsg) {
        body.systemInstruction = {
          parts: [{ text: systemMsg.content }],
        }
      }

      const response = await axios.post(
        `${this.baseUrl}/models/${this.model}:generateContent?key=${this.apiKey}`,
        body,
        { timeout: 60000 },
      )

      const text =
        response.data.candidates?.[0]?.content?.parts?.[0]?.text || ''
      return text.trim()
    } catch (err: any) {
      const status = err?.response?.status
      this.logger.error(`Gemini chat error: ${err.message}`)
      if (status === 429) {
        return 'I am currently rate-limited by the Gemini API (free tier: 15 req/min). Please wait a moment and try again.'
      }
      return this.unavailableMessage()
    }
  }

  // ── Text Generation (single prompt) ──

  /**
   * Generate text from a single prompt (used by orchestrator, summarization, causal).
   */
  async generate(
    prompt: string,
    options?: { temperature?: number; maxTokens?: number },
  ): Promise<string> {
    if (!this.apiKey) return this.unavailableMessage()

    try {
      const body = {
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: options?.temperature ?? 0.7,
          maxOutputTokens: options?.maxTokens ?? 4096,
        },
      }

      const response = await axios.post(
        `${this.baseUrl}/models/${this.model}:generateContent?key=${this.apiKey}`,
        body,
        { timeout: 60000 },
      )

      const text =
        response.data.candidates?.[0]?.content?.parts?.[0]?.text || ''
      return text.trim()
    } catch (err: any) {
      const status = err?.response?.status
      this.logger.error(`Gemini generate error: ${err.message}`)
      if (status === 429) {
        return 'Rate limited. Please wait a moment and try again.'
      }
      return this.unavailableMessage()
    }
  }

  // ── Embeddings ──

  /**
   * Generate a text embedding vector using Gemini's text-embedding model.
   * Returns an array of floats (768 dimensions for text-embedding-004).
   */
  async embed(text: string): Promise<number[]> {
    if (!this.apiKey) return []

    try {
      const response = await axios.post(
        `${this.baseUrl}/models/${this.embeddingModel}:embedContent?key=${this.apiKey}`,
        {
          model: `models/${this.embeddingModel}`,
          content: { parts: [{ text }] },
        },
        { timeout: 30000 },
      )

      return response.data.embedding?.values || []
    } catch (err: any) {
      this.logger.error(`Gemini embed error: ${err.message}`)
      return []
    }
  }

  /**
   * Generate embeddings for multiple texts in sequence.
   * Gemini doesn't support batch embedding, so we call sequentially.
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    const embeddings: number[][] = []
    for (const text of texts) {
      const emb = await this.embed(text)
      embeddings.push(emb)
      // Small delay to avoid hitting rate limits
      await new Promise((r) => setTimeout(r, 200))
    }
    return embeddings
  }

  // ── Helpers ──

  private unavailableMessage(): string {
    return "I'm running in offline mode \u2014 the Gemini API key is not configured. To enable AI chat, add GEMINI_API_KEY to your .env file.\n\nI can still help with data queries. Try asking about specific tickers using the analysis endpoints directly."
  }
}
