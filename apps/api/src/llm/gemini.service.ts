import { Injectable, OnModuleInit, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'

interface GroqModelLimits {
  rpm: number
  tpm: number
  tpd: number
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

const COMPACT_SYSTEM_PROMPT = `You are a concise financial analyst. Use minimal words. Respond with symbols where possible: ↑ for positive, ↓ for negative, → for neutral, ± for mixed. Never use fluff.`

@Injectable()
export class GeminiService implements OnModuleInit {
  private readonly logger = new Logger(GeminiService.name)
  private readonly apiKey: string
  private readonly groqApiKey: string
  private readonly githubApiKey: string
  private readonly model: string
  private readonly embeddingModel: string
  private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta'
  private readonly groqBaseUrl = 'https://api.groq.com/openai/v1'
  private readonly githubBaseUrl = 'https://models.inference.ai.azure.com'
  available = false

  private stats = {
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    errors: 0,
  }

  private lastRequestTime = 0
  private readonly minInterval = 1000 
  private requestQueue: (() => void)[] = []
  private processingQueue = false

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get('GEMINI_API_KEY') || ''
    this.groqApiKey = this.config.get('GROQ_API_KEY') || ''
    this.githubApiKey = this.config.get('GITHUB_TOKEN') || this.config.get('GITHUB_API_KEY') || ''
    this.model = this.config.get('GEMINI_MODEL') || 'gemma-4-31b-it'
    this.embeddingModel = this.config.get('GEMINI_EMBEDDING_MODEL') || 'text-embedding-004'
  }

  async onModuleInit() {
    if (!this.apiKey && !this.groqApiKey && !this.githubApiKey) {
      this.logger.warn('No LLM API keys (Gemini/Groq/GitHub) set — LLM features disabled')
      return
    }
    
    this.available = true
    if (this.githubApiKey) {
      this.logger.log('GitHub Models configured as primary LLM.')
    } else if (this.groqApiKey) {
      this.logger.log('Groq configured as primary LLM.')
    } else {
      this.logger.log(`Gemini service available (model: ${this.model})`)
    }
  }

  getTokenStats() {
    return { ...this.stats }
  }

  private async enqueueRequest<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.requestQueue.push(async () => {
        try {
          const result = await this.retryWithBackoff(fn)
          resolve(result)
        } catch (err) {
          reject(err)
        }
      })
      this.processQueue()
    })
  }

  private async processQueue() {
    if (this.processingQueue || this.requestQueue.length === 0) return
    this.processingQueue = true

    while (this.requestQueue.length > 0) {
      const now = Date.now()
      const wait = Math.max(0, this.lastRequestTime + this.minInterval - now)
      if (wait > 0) await new Promise(r => setTimeout(r, wait))

      const fn = this.requestQueue.shift()
      if (fn) {
        this.lastRequestTime = Date.now()
        fn()
      }
    }

    this.processingQueue = false
  }

  private async retryWithBackoff<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
    let delay = 1000
    for (let i = 0; i < retries; i++) {
      try {
        return await fn()
      } catch (err: any) {
        if (i === retries - 1 || ![429, 503].includes(err.response?.status)) {
          throw err
        }
        this.logger.warn(`Rate limited or service unavailable, retrying in ${delay}ms...`)
        await new Promise(r => setTimeout(r, delay))
        delay *= 2
      }
    }
    throw new Error('Retries exhausted')
  }

  async chat(
    messages: { role: string; content: string }[],
    options?: LlmOptions,
  ): Promise<string> {
    this.stats.requests++
    try {
      // Prioritize Gemini if available to ensure gemma-4-31b-it is used
      if (this.apiKey) {
        const geminiResponse = await this.chatGemini(messages, options)
        if (!this.isUnavailableMessage(geminiResponse)) {
          return geminiResponse
        }
      }

      if (this.githubApiKey) {
        const githubResponse = await this.chatGitHub(messages, options)
        if (!this.isUnavailableMessage(githubResponse)) {
          return githubResponse
        }
      }

      if (this.groqApiKey) {
        const groqResponse = await this.chatGroq(messages, options)
        if (!this.isUnavailableMessage(groqResponse)) {
          return groqResponse
        }
      }

      return this.unavailableMessage()
    } catch (err: any) {
      this.stats.errors++
      this.logger.warn(`Primary chat flow failed: ${err.message}`)
      return this.unavailableMessage()
    }
  }

  async generate(
    prompt: string,
    options?: LlmOptions,
  ): Promise<string> {
    return this.chat([{ role: 'user', content: prompt }], options)
  }

  private updateStats(usage: any) {
    if (!usage) return
    this.stats.promptTokens += usage.prompt_tokens || usage.promptTokens || 0
    this.stats.completionTokens += usage.completion_tokens || usage.completionTokens || usage.candidatesTokenCount || 0
    this.stats.totalTokens += usage.total_tokens || usage.totalTokens || usage.totalTokenCount || 0
  }

  private async chatGitHub(
    messages: { role: string; content: string }[],
    options?: LlmOptions,
  ): Promise<string> {
    try {
      const model = options?.model || 'gpt-4o'
      const finalMessages = this.prepareOpenAiMessages(messages, options)

      const response = await this.enqueueRequest(() => axios.post(
        `${this.githubBaseUrl}/chat/completions`,
        {
          model,
          messages: finalMessages,
          temperature: options?.temperature ?? 0.3,
          max_tokens: options?.maxTokens ?? 2048,
        },
        {
          headers: { 
            Authorization: `Bearer ${this.githubApiKey}`,
            'Content-Type': 'application/json'
          },
          timeout: 45000,
        },
      ))

      this.updateStats(response.data.usage)
      return response.data.choices?.[0]?.message?.content?.trim() || ''
    } catch (err: any) {
      this.logger.error(`GitHub Models chat failed: ${err?.response?.data?.error?.message || err.message}`)
      return this.unavailableMessage()
    }
  }

  private async chatGroq(
    messages: { role: string; content: string }[],
    options?: LlmOptions,
  ): Promise<string> {
    try {
      const model = options?.model || 'llama-3.3-70b-versatile'
      const finalMessages = this.prepareOpenAiMessages(messages, options)

      const response = await this.enqueueRequest(() => axios.post(
        `${this.groqBaseUrl}/chat/completions`,
        {
          model,
          messages: finalMessages,
          temperature: options?.temperature ?? 0.3,
          max_tokens: options?.maxTokens ?? 2048,
        },
        {
          headers: { 
            Authorization: `Bearer ${this.groqApiKey}`,
            'Content-Type': 'application/json'
          },
          timeout: 30000,
        },
      ))

      this.updateStats(response.data.usage)
      return response.data.choices?.[0]?.message?.content?.trim() || ''
    } catch (err: any) {
      this.logger.error(`Groq chat failed: ${err?.response?.data?.error?.message || err.message}`)
      return this.unavailableMessage()
    }
  }

  private async chatGemini(
    messages: { role: string; content: string }[],
    options?: LlmOptions,
  ): Promise<string> {
    try {
      const model = options?.model || this.model
      const contents = messages.map(m => ({
        role: m.role === 'assistant' ? 'model' : m.role === 'system' ? 'user' : m.role,
        parts: [{ text: m.content }]
      }))

      const response = await this.enqueueRequest(() => axios.post(
        `${this.baseUrl}/models/${model}:generateContent?key=${this.apiKey}`,
        {
          contents,
          generationConfig: {
            temperature: options?.temperature ?? 0.3,
            maxOutputTokens: options?.maxTokens ?? 2048,
          }
        },
        { timeout: 30000 }
      ))

      this.updateStats(response.data.usageMetadata)
      return response.data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || ''
    } catch (err: any) {
      this.logger.error(`Gemini chat failed: ${err?.response?.data?.error?.message || err.message}`)
      return this.unavailableMessage()
    }
  }

  private prepareOpenAiMessages(messages: { role: string; content: string }[], options?: LlmOptions) {
    const systemMsg = messages.find(m => m.role === 'system')
    const convMsgs = messages.filter(m => m.role !== 'system')

    const sanitized: { role: string; content: string }[] = []
    for (const msg of convMsgs) {
      const role = msg.role === 'model' ? 'assistant' : msg.role
      if (sanitized.length > 0 && sanitized[sanitized.length - 1].role === role) {
        sanitized[sanitized.length - 1].content += '\n' + msg.content
      } else {
        sanitized.push({ role, content: msg.content })
      }
    }

    let finalMessages = systemMsg
      ? [{ role: 'system', content: systemMsg.content }, ...sanitized]
      : sanitized

    if (options?.compactMode) {
      finalMessages = this.buildCompactMessages(finalMessages)
    }

    return finalMessages
  }

  private buildCompactMessages(messages: any[]) {
    const systemIdx = messages.findIndex(m => m.role === 'system')
    if (systemIdx !== -1) {
      messages[systemIdx].content = COMPACT_SYSTEM_PROMPT + '\n' + messages[systemIdx].content
    } else {
      messages.unshift({ role: 'system', content: COMPACT_SYSTEM_PROMPT })
    }
    return messages
  }

  async embed(text: string): Promise<number[]> {
    if (!this.apiKey) return []
    try {
      const response = await this.enqueueRequest(() => axios.post(
        `${this.baseUrl}/models/${this.embeddingModel}:embedContent?key=${this.apiKey}`,
        {
          model: `models/${this.embeddingModel}`,
          content: { parts: [{ text }] }
        }
      ))
      return response.data.embedding?.values || []
    } catch (err: any) {
      this.logger.error(`Gemini embedding failed: ${err.message}`)
      return []
    }
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (!this.apiKey || !texts.length) return texts.map(() => [])
    try {
      const requests = texts.map(text => ({
        model: `models/${this.embeddingModel}`,
        content: { parts: [{ text }] }
      }))

      const response = await this.enqueueRequest(() => axios.post(
        `${this.baseUrl}/models/${this.embeddingModel}:batchEmbedContents?key=${this.apiKey}`,
        { requests }
      ))

      return response.data.embeddings?.map((e: any) => e.values) || texts.map(() => [])
    } catch (err: any) {
      this.logger.error(`Gemini batch embedding failed: ${err.message}`)
      return texts.map(() => [])
    }
  }

  async checkAvailability(): Promise<boolean> {
    if (!this.apiKey && !this.groqApiKey && !this.githubApiKey) return false
    try {
      await this.generate('ping', { maxTokens: 5 })
      return true
    } catch {
      return false
    }
  }

  preferredProvider(): 'github' | 'groq' | 'gemini' | 'none' {
    if (this.apiKey) return 'gemini'
    if (this.githubApiKey) return 'github'
    if (this.groqApiKey) return 'groq'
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
