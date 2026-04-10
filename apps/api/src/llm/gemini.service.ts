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

  // ── Rate Limiting (Free tier: 15 RPM) ──
  private lastRequestTime = 0
  private readonly minInterval = 5000 // 5 seconds between calls (~12 RPM) to be safe
  private requestQueue: (() => void)[] = []
  private processingQueue = false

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
    } catch (err: any) {
      this.logger.warn(`Gemini API unreachable — LLM features disabled: ${err.message}`)
    }
  }

  async checkAvailability(): Promise<boolean> {
    if (!this.apiKey) return false
    try {
      await this.enqueueRequest(() => 
        axios.get(`${this.baseUrl}/models?key=${this.apiKey}`, {
          timeout: 10000,
        })
      )
      this.available = true
      return true
    } catch {
      this.available = false
      return false
    }
  }

  /**
   * Enqueue a request to respect rate limits.
   */
  private async enqueueRequest<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.requestQueue.push(async () => {
        try {
          const result = await this.retryWithBackoff(fn)
          resolve(result)
        } catch (err) {
          reject(err)
        } finally {
          this.lastRequestTime = Date.now() // Update after request finishes
        }
      });
      this.processQueue()
    })
  }

  private async processQueue() {
    if (this.processingQueue || this.requestQueue.length === 0) return
    this.processingQueue = true

    while (this.requestQueue.length > 0) {
      const now = Date.now()
      const wait = Math.max(0, this.lastRequestTime + this.minInterval - now)
      
      if (wait > 0) {
        await new Promise(r => setTimeout(r, wait))
      }

      const next = this.requestQueue.shift()
      if (next) {
        // We don't set lastRequestTime here anymore, it's set in the wrapper above
        // to ensure we wait 5s AFTER the previous request completed.
        await next()
      }
    }

    this.processingQueue = false
  }

  private async retryWithBackoff<T>(fn: () => Promise<T>, retries = 3, delay = 2000): Promise<T> {
    try {
      return await fn()
    } catch (err: any) {
      if ((err?.response?.status === 429 || err?.response?.status === 503) && retries > 0) {
        const jitter = Math.random() * 1000
        const totalDelay = delay + jitter
        this.logger.warn(`Gemini ${err.response.status}. Retrying in ${Math.round(totalDelay)}ms...`)
        await new Promise(r => setTimeout(r, totalDelay))
        return this.retryWithBackoff(fn, retries - 1, delay * 2)
      }
      throw err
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

    return this.enqueueRequest(async () => {
      const contents = messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }))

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
    })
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

    return this.enqueueRequest(async () => {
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
    })
  }

  // ── Embeddings ──

  /**
   * Generate a text embedding vector using Gemini's text-embedding model.
   * Returns an array of floats (768 dimensions for text-embedding-004).
   */
  async embed(text: string): Promise<number[]> {
    if (!this.apiKey) return []

    return this.enqueueRequest(async () => {
      const response = await axios.post(
        `${this.baseUrl}/models/${this.embeddingModel}:embedContent?key=${this.apiKey}`,
        {
          model: `models/${this.embeddingModel}`,
          content: { parts: [{ text }] },
        },
        { timeout: 30000 },
      )

      return response.data.embedding?.values || []
    })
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
    }
    return embeddings
  }

  // ── Helpers ──

  private unavailableMessage(): string {
    return "I'm running in offline mode \u2014 the Gemini API key is not configured. To enable AI chat, add GEMINI_API_KEY to your .env file.\n\nI can still help with data queries. Try asking about specific tickers using the analysis endpoints directly."
  }
}
