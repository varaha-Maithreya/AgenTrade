import { Injectable, OnModuleInit, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'

interface GroqModelLimits {
  rpm: number
  tpm: number
  tpd: number
}

interface TokenUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

interface LlmOptions {
  temperature?: number
  maxTokens?: number
  stopSequences?: string[]
  thinkingBudget?: number
  responseSchema?: object
  compactMode?: boolean
  model?: string
}

const GROQ_MODEL_LIMITS: Record<string, GroqModelLimits> = {
  'llama-3.3-70b-versatile': { rpm: 30, tpm: 500000, tpd: 5000000 },
  'llama-3.1-8b-instant': { rpm: 30, tpm: 500000, tpd: 5000000 },
  'llama-3.2-11b-vision-preview': { rpm: 15, tpm: 250000, tpd: 2500000 },
  'mixtral-8x7b-32768': { rpm: 15, tpm: 150000, tpd: 1500000 },
}

const COMPACT_SYSTEM_PROMPT = `You are a concise financial analyst. Use minimal words. Respond with symbols where possible: ↑ for positive, ↓ for negative, → for neutral, ± for mixed. Never use fluff.`

@Injectable()
export class GeminiService implements OnModuleInit {
  private readonly logger = new Logger(GeminiService.name)
  private readonly apiKey: string
  private readonly groqApiKey: string
  private readonly model: string
  private readonly embeddingModel: string
  private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta'
  private readonly groqBaseUrl = 'https://api.groq.com/openai/v1'
  available = false

  private groqUsage = {
    requests: [] as number[],
    tokens: 0,
    dailyTokens: 0,
    dailyReset: 0,
  }

  private lastRequestTime = 0
  private readonly minInterval = 2000
  private requestQueue: (() => void)[] = []
  private processingQueue = false

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get('GEMINI_API_KEY') || ''
    this.groqApiKey = this.config.get('GROQ_API_KEY') || ''
    this.model = this.config.get('GEMINI_MODEL') || 'gemini-2.0-flash'
    this.embeddingModel = this.config.get('GEMINI_EMBEDDING_MODEL') || 'text-embedding-004'
  }

  async onModuleInit() {
    if (!this.apiKey && !this.groqApiKey) {
      this.logger.warn('Neither GEMINI_API_KEY nor GROQ_API_KEY set — LLM features disabled')
      return
    }
    
    try {
      if (this.apiKey) {
        const geminiOk = await this.checkAvailability()
        if (geminiOk) {
          this.logger.log(`Gemini service available (model: ${this.model})`)
          this.available = true
        } else {
          this.logger.warn('Gemini API reachable but returned error or invalid state')
          if (this.groqApiKey) {
            this.logger.log('Using Groq as primary LLM (Gemini fallback active).')
            this.available = true
          }
        }
      } else {
        this.logger.log('Gemini key missing, using Groq as primary LLM.')
        this.available = true
      }
    } catch (err: any) {
      this.logger.warn(`Gemini API unreachable — falling back to Groq: ${err.message}`)
      if (this.groqApiKey) this.available = true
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
      return true
    } catch (err: any) {
      this.logger.debug(`Gemini availability check failed: ${err.message}`)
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
          this.lastRequestTime = Date.now()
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
        await next()
      }
    }

    this.processingQueue = false
  }

  private async retryWithBackoff<T>(fn: () => Promise<T>, retries = 3, delay = 2000): Promise<T> {
    try {
      return await fn()
    } catch (err: any) {
      const status = err?.response?.status
      // Rate-limit responses should fail fast so chat can return deterministic fallback
      // before upstream proxies time out.
      if ((status === 503 || status === 500) && retries > 0) {
        const jitter = Math.random() * 1000
        const totalDelay = delay + jitter
        this.logger.warn(`LLM Error ${status}. Retrying in ${Math.round(totalDelay)}ms...`)
        await new Promise(r => setTimeout(r, totalDelay))
        return this.retryWithBackoff(fn, retries - 1, delay * 2)
      }
      throw err
    }
  }

  // ── Chat Completions ──

  async chat(
    messages: { role: string; content: string }[],
    options?: LlmOptions,
  ): Promise<string> {
    try {
      if (this.groqApiKey) {
        const groqResponse = await this.chatGroq(messages, options)
        if (!this.isUnavailableMessage(groqResponse)) {
          return groqResponse
        }
        this.logger.warn('Groq chat unavailable, falling back to Gemini...')
      }

      if (this.apiKey) {
        return await this.chatGemini(messages, options)
      }
      return this.unavailableMessage()
    } catch (err: any) {
      this.logger.warn(`Primary chat flow failed: ${err.message}`)
      if (this.apiKey) {
        try {
          return await this.chatGemini(messages, options)
        } catch (fallbackErr: any) {
          this.logger.error(`Gemini fallback failed: ${fallbackErr.message}`)
        }
      }
      return this.unavailableMessage()
    }
  }

  private async checkGroqRateLimit(model: string): Promise<void> {
    const limits = GROQ_MODEL_LIMITS[model] || GROQ_MODEL_LIMITS['llama-3.3-70b-versatile']
    const now = Date.now()
    const minuteAgo = now - 60000
    const dayAgo = now - 86400000

    this.groqUsage.requests = this.groqUsage.requests.filter(t => t > minuteAgo)
    this.groqUsage.dailyTokens = this.groqUsage.dailyTokens > dayAgo ? this.groqUsage.dailyTokens : 0

    if (this.groqUsage.requests.length >= limits.rpm) {
      const oldestInMinute = this.groqUsage.requests[0]
      const wait = oldestInMinute + 60000 - now
      if (wait > 0) {
        this.logger.warn(`Groq RPM limit reached, waiting ${Math.round(wait / 1000)}s`)
        await new Promise(r => setTimeout(r, wait))
      }
    }

    if (this.groqUsage.dailyTokens >= limits.tpd) {
      const waitUntilMidnight = 86400000 - (now % 86400000)
      this.logger.warn(`Groq TPD limit reached, waiting until midnight (${Math.round(waitUntilMidnight / 1000 / 60)}min)`)
      await new Promise(r => setTimeout(r, waitUntilMidnight))
    }
  }

  private async trackGroqTokens(usage: TokenUsage) {
    this.groqUsage.tokens += usage.totalTokens
    this.groqUsage.dailyTokens += usage.totalTokens
    this.groqUsage.requests.push(Date.now())
  }

  getGroqUsage() {
    const limits = GROQ_MODEL_LIMITS['llama-3.3-70b-versatile']
    const minuteAgo = Date.now() - 60000
    const currentRPM = this.groqUsage.requests.filter(t => t > minuteAgo).length
    return {
      currentRPM,
      rpmLimit: limits.rpm,
      currentTPM: this.groqUsage.tokens,
      tpmLimit: limits.tpm,
      dailyTokens: this.groqUsage.dailyTokens,
      tpdLimit: limits.tpd,
    }
  }

  private buildGenerationConfig(options?: LlmOptions): any {
    const config: any = {
      temperature: options?.temperature ?? 0.3,
      maxOutputTokens: options?.maxTokens ?? 1024,
    }

    if (options?.stopSequences?.length) {
      config.stopSequences = options.stopSequences
    }

    if (options?.thinkingBudget !== undefined) {
      config.thinkingConfig = { thinkingBudget: options.thinkingBudget }
    }

    if (options?.responseSchema) {
      config.responseMimeType = 'application/json'
      config.responseSchema = options.responseSchema
    }

    return config
  }

  private buildCompactMessages(messages: { role: string; content: string }[], compact: boolean): { role: string; content: string }[] {
    if (!compact) return messages
    
    const systemIdx = messages.findIndex(m => m.role === 'system')
    if (systemIdx >= 0) {
      messages[systemIdx].content = COMPACT_SYSTEM_PROMPT + '\n\n' + messages[systemIdx].content
    } else {
      messages = [{ role: 'system', content: COMPACT_SYSTEM_PROMPT }, ...messages]
    }
    return messages
  }

  private async chatGemini(
    messages: { role: string; content: string }[],
    options?: LlmOptions,
  ): Promise<string> {
    return this.enqueueRequest(async () => {
      const compactMessages = this.buildCompactMessages([...messages], options?.compactMode || false)
      const contents = compactMessages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }))

      const systemMsg = compactMessages.find((m) => m.role === 'system')
      const body: any = {
        contents,
        generationConfig: this.buildGenerationConfig(options),
      }

      if (systemMsg) body.systemInstruction = { parts: [{ text: systemMsg.content }] }

      const response = await axios.post(
        `${this.baseUrl}/models/${this.model}:generateContent?key=${this.apiKey}`,
        body,
        { timeout: 60000 },
      )

      return response.data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || ''
    })
  }

  private async chatGroq(
    messages: { role: string; content: string }[],
    options?: LlmOptions,
  ): Promise<string> {
    try {
      const model = options?.model || 'llama-3.3-70b-versatile'
      await this.checkGroqRateLimit(model)

      // Separate system message (must be first) from conversation messages
      const systemMsg = messages.find(m => m.role === 'system')
      const convMsgs = messages.filter(m => m.role !== 'system')

      // Sanitize: ensure strict user/assistant alternation (Groq requirement)
      const sanitized: { role: string; content: string }[] = []
      for (const msg of convMsgs) {
        const role = msg.role === 'model' ? 'assistant' : msg.role // Gemini → OpenAI role
        if (sanitized.length > 0 && sanitized[sanitized.length - 1].role === role) {
          // Merge consecutive same-role messages
          sanitized[sanitized.length - 1].content += '\n' + msg.content
        } else {
          sanitized.push({ role, content: msg.content })
        }
      }
      // Ensure last message is 'user'; avoid ending on 'assistant'
      if (sanitized.length > 0 && sanitized[sanitized.length - 1].role !== 'user') {
        sanitized.pop()
      }
      if (sanitized.length === 0) {
        return this.unavailableMessage()
      }

      const finalMessages = systemMsg
        ? [systemMsg, ...sanitized]
        : sanitized

      const stopSeq = options?.stopSequences?.length ? { stop: options.stopSequences } : undefined
      const response = await axios.post(
        `${this.groqBaseUrl}/chat/completions`,
        {
          model,
          messages: options?.compactMode
            ? this.buildCompactMessages(finalMessages, true)
            : finalMessages,
          temperature: options?.temperature ?? 0.3,
          max_tokens: options?.maxTokens ?? 1024,
          ...stopSeq,
        },
        {
          headers: { Authorization: `Bearer ${this.groqApiKey}` },
          timeout: 30000,
        },
      )

      const usage = response.data.usage
      if (usage) {
        await this.trackGroqTokens({
          promptTokens: usage.prompt_tokens || 0,
          completionTokens: usage.completion_tokens || 0,
          totalTokens: usage.total_tokens || 0,
        })
      }

      return response.data.choices?.[0]?.message?.content?.trim() || ''
    } catch (err: any) {
      this.logger.error(`Groq chat failed: ${err.message}`)
      return this.unavailableMessage()
    }
  }

  // ── Text Generation ──

  async generate(
    prompt: string,
    options?: LlmOptions,
  ): Promise<string> {
    try {
      if (this.groqApiKey) {
        const groqResponse = await this.chatGroq([{ role: 'user', content: prompt }], options)
        if (!this.isUnavailableMessage(groqResponse)) {
          return groqResponse
        }
        this.logger.warn('Groq generation unavailable, falling back to Gemini...')
      }

      if (this.apiKey) {
        return await this.generateGemini(prompt, options)
      }
      return this.unavailableMessage()
    } catch (err: any) {
      this.logger.warn(`Primary generation flow failed: ${err.message}`)
      if (this.apiKey) {
        try {
          return await this.generateGemini(prompt, options)
        } catch (fallbackErr: any) {
          this.logger.error(`Gemini generation fallback failed: ${fallbackErr.message}`)
        }
      }
      return this.unavailableMessage()
    }
  }

  private async generateGemini(
    prompt: string,
    options?: LlmOptions,
  ): Promise<string> {
    return this.enqueueRequest(async () => {
      const compactPrompt = options?.compactMode 
        ? `${COMPACT_SYSTEM_PROMPT}\n\n${prompt}` 
        : prompt
      
      const body = {
        contents: [{ role: 'user', parts: [{ text: compactPrompt }] }],
        generationConfig: this.buildGenerationConfig(options),
      }
      const response = await axios.post(
        `${this.baseUrl}/models/${this.model}:generateContent?key=${this.apiKey}`,
        body,
        { timeout: 60000 },
      )
      return response.data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || ''
    })
  }

  // ── Embeddings ──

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

  async embedBatch(texts: string[]): Promise<number[][]> {
    const embeddings: number[][] = []
    for (const text of texts) {
      const emb = await this.embed(text)
      embeddings.push(emb)
    }
    return embeddings
  }

  getTokenStats() {
    return {
      gemini: { available: this.available },
      groq: this.getGroqUsage(),
    }
  }

  hasGroqConfigured(): boolean {
    return Boolean(this.groqApiKey)
  }

  hasGeminiConfigured(): boolean {
    return Boolean(this.apiKey)
  }

  preferredProvider(): 'groq' | 'gemini' | 'none' {
    if (this.groqApiKey) return 'groq'
    if (this.apiKey) return 'gemini'
    return 'none'
  }

  private isUnavailableMessage(text: string): boolean {
    const lower = (text || '').toLowerCase()
    return (
      lower.includes('llm engine is currently unavailable') ||
      lower.includes('llm services are currently unavailable') ||
      lower.includes('please ensure gemini_api_key') ||
      lower.includes('please ensure groq_api_key')
    )
  }

  private unavailableMessage(): string {
    return "The LLM engine is currently unavailable. Please ensure GEMINI_API_KEY or GROQ_API_KEY is configured in your .env file."
  }
}
