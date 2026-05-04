import { Injectable, OnModuleInit, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'

interface GroqModelLimits {
  rpm: number
  tpm: number
  tpd: number
}

export interface LlmOptions {
  model?: string
  temperature?: number
  maxTokens?: number
  topP?: number
  topK?: number
  stopSequences?: string[]
  thinkingBudget?: number
  responseSchema?: object
  compactMode?: boolean
  tools?: any[]
  toolChoice?: 'auto' | 'none' | 'any'
}

export interface LlmResponse {
  text: string
  thought?: string
  functionCalls?: { name: string; args: any; id?: string }[]
  usage?: any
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
    this.logger.log(`Initializing LLM Service: Gemini=${!!this.apiKey}, Groq=${!!this.groqApiKey}, GitHub=${!!this.githubApiKey}`)
    if (!this.apiKey && !this.groqApiKey && !this.githubApiKey) {
      this.logger.warn('No LLM API keys (Gemini/Groq/GitHub) set — LLM features disabled')
      return
    }
    
    this.available = true
    this.logger.log(`LLM Engine Active. Default Model: ${this.model}`)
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
    const res = await this.chatStructured(messages, options)
    return res.text
  }

  async chatStructured(
    messages: { role: string; content: string }[],
    options?: LlmOptions,
  ): Promise<LlmResponse> {
    this.stats.requests++
    try {
      if (this.apiKey) {
        try {
          return await this.chatGemini(messages, options)
        } catch (err: any) {
          // Automatic fallback to Gemini Flash if Gemma 4 is rate-limited or busy
          if (err.response?.status === 429 || err.message?.includes('busy')) {
            this.logger.warn(`Gemma 4 rate-limited, falling back to gemini-2.0-flash...`)
            return await this.chatGemini(messages, { ...options, model: 'gemini-2.0-flash' })
          }
          throw err
        }
      }

      if (this.githubApiKey) {
        const text = await this.chatGitHub(messages, options)
        return { text }
      }

      if (this.groqApiKey) {
        const text = await this.chatGroq(messages, options)
        return { text }
      }

      return { text: this.unavailableMessage() }
    } catch (err: any) {
      this.stats.errors++
      this.logger.warn(`Primary chat flow failed: ${err.message}`)
      return { text: this.unavailableMessage() }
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
    this.stats.promptTokens += usage.prompt_tokens || usage.promptTokenCount || 0
    this.stats.completionTokens += usage.completion_tokens || usage.candidatesTokenCount || 0
    this.stats.totalTokens += usage.total_tokens || usage.totalTokenCount || 0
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
  ): Promise<LlmResponse> {
    try {
      const model = options?.model || this.model
      
      const systemMsg = messages.find(m => m.role === 'system')
      const conversation = messages.filter(m => m.role !== 'system')

      const contents: any[] = []
      for (const m of conversation) {
        if (m.role === 'tool') {
          const toolPart = {
            functionResponse: {
              name: (m as any).name,
              response: { content: m.content }
            }
          }
          
          const lastTurn = contents[contents.length - 1]
          if (lastTurn && lastTurn.role === 'user' && lastTurn.parts.some((p: any) => p.functionResponse)) {
            lastTurn.parts.push(toolPart)
          } else {
            contents.push({
              role: 'user',
              parts: [toolPart]
            })
          }
          continue
        }

        const role = m.role === 'assistant' ? 'model' : 'user'
        const parts: any[] = []
        
        if (m.content) {
          parts.push({ text: m.content })
        }

        // Re-inject function calls for model turns
        if (role === 'model' && (m as any).functionCalls) {
          for (const call of (m as any).functionCalls) {
            parts.push({
              functionCall: {
                name: call.name,
                args: call.args,
                id: call.id
              }
            })
          }
        }

        if (parts.length === 0 && role === 'model') {
          parts.push({ text: '...' }) // Google API requires at least one part
        }

        if (contents.length > 0 && contents[contents.length - 1].role === role && !contents[contents.length - 1].parts.some((p: any) => p.functionResponse)) {
          contents[contents.length - 1].parts.push(...parts)
        } else {
          contents.push({
            role,
            parts
          })
        }
      }

      const payload: any = {
        contents,
        generationConfig: {
          temperature: options?.temperature ?? 0.3,
          maxOutputTokens: options?.maxTokens ?? 2048,
          stopSequences: options?.stopSequences,
        }
      }

      if (systemMsg) {
        if (contents.length > 0 && contents[0].role === 'user') {
          contents[0].parts[0].text = `INSTRUCTIONS:\n${systemMsg.content}\n\nUSER QUERY:\n${contents[0].parts[0].text}`
        }
        payload.system_instruction = {
          parts: [{ text: systemMsg.content }]
        }
      }

      if (options?.tools) {
        payload.tools = [{ function_declarations: options.tools }]
        if (options.toolChoice) {
          payload.tool_config = {
            function_calling_config: {
              mode: options.toolChoice.toUpperCase()
            }
          }
        }
      }

      const response = await this.enqueueRequest(() => axios.post(
        `${this.baseUrl}/models/${model}:generateContent?key=${this.apiKey}`,
        payload,
        { timeout: 90000 }
      ))

      this.updateStats(response.data.usageMetadata)
      
      const candidate = response.data.candidates?.[0]
      if (!candidate) return { text: '' }

      const parts = candidate.content?.parts || []
      const text = parts.filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join('\n').trim()
      const thought = parts.find((p: any) => p.thought)?.text || undefined
      const functionCalls = parts
        .filter((p: any) => p.functionCall)
        .map((p: any) => ({
          name: p.functionCall.name,
          args: p.functionCall.args,
          id: p.functionCall.id
        }))

      return {
        text,
        thought,
        functionCalls: functionCalls.length > 0 ? functionCalls : undefined,
        usage: response.data.usageMetadata
      }
    } catch (err: any) {
      const errorData = err.response?.data?.error
      const status = err.response?.status
      const message = errorData?.message || err.message
      this.logger.error(`Gemini chat failed [${status}]: ${message}`)
      if (errorData?.details) {
        this.logger.error(`Error Details: ${JSON.stringify(errorData.details)}`)
      }
      return { text: this.unavailableMessage() }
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
    if (!this.apiKey && !this.groqApiKey && !this.githubApiKey) {
      return "The LLM engine is currently unavailable. Please ensure GEMINI_API_KEY or GROQ_API_KEY is configured in your .env file."
    }
    return "The LLM engine is experiencing connectivity issues or rate limits. Please check your internet connection or retry in a few moments."
  }
}
