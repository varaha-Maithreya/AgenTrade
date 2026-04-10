import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'

export interface BenchmarkResult {
  model: string
  task: string
  accuracy: number | null
  latencyMs: number
  tokensPerSec: number | null
  memoryMB: number | null
  score: number
  runAt: Date
  details?: Record<string, unknown>
}

interface SentimentTestCase {
  text: string
  expectedLabel: 'positive' | 'negative' | 'neutral'
}

interface SummarizationTestCase {
  text: string
  referenceSummary: string
}

@Injectable()
export class BenchmarkService {
  private readonly logger = new Logger(BenchmarkService.name)

  private readonly benchmarkModels = [
    'gemini-2.0-flash',
  ]

  private readonly sentimentTestCases: SentimentTestCase[] = [
    { text: 'Nvidia reported record quarterly revenue driven by strong AI chip demand, beating analyst estimates by 15%.', expectedLabel: 'positive' },
    { text: 'Tesla faces recall of 2 million vehicles over autopilot safety concerns, shares drop 5% in premarket trading.', expectedLabel: 'negative' },
    { text: 'Apple announced its annual developer conference will be held in June as scheduled.', expectedLabel: 'neutral' },
    { text: 'JPMorgan raises S&P 500 year-end target citing resilient economy and easing inflation pressures.', expectedLabel: 'positive' },
    { text: 'Boeing reports another quarterly loss as 737 MAX production issues continue to delay deliveries.', expectedLabel: 'negative' },
    { text: 'The Federal Reserve kept interest rates unchanged at 5.25-5.50% range as expected by markets.', expectedLabel: 'neutral' },
    { text: 'Amazon Web Services revenue growth accelerates to 20% year-over-year, cloud segment shows strong momentum.', expectedLabel: 'positive' },
    { text: 'Meta Platforms faces new EU regulatory scrutiny over data privacy practices, potential fines loom.', expectedLabel: 'negative' },
    { text: 'Microsoft announces quarterly dividend of $0.75 per share, payable to shareholders of record.', expectedLabel: 'neutral' },
    { text: 'Advanced Micro Devices gains market share in data center CPUs, challenging Intel dominance.', expectedLabel: 'positive' },
  ]

  private readonly summarizationTestCases: SummarizationTestCase[] = [
    {
      text: 'Federal Reserve Chairman Jerome Powell signaled that the central bank is prepared to cut interest rates in the coming months as inflation continues to cool toward the 2% target. The Fed kept rates steady at its latest meeting but updated projections show three quarter-point cuts expected this year. Powell noted that the labor market remains resilient but is gradually cooling, and that the risks to achieving both the employment and inflation goals are coming into better balance.',
      referenceSummary: 'Fed signals rate cuts ahead as inflation cools toward 2% target, with three cuts projected this year.',
    },
    {
      text: 'Nvidia Corporation reported fiscal fourth-quarter revenue of $22.1 billion, up 265% from a year ago, driven by unprecedented demand for its AI accelerators. Data center revenue surged 409% to $18.4 billion. The company also announced a 10-for-1 stock split and raised its quarterly dividend by 150%. CEO Jensen Huang said a new generation of AI chips is in full production and demand significantly exceeds supply.',
      referenceSummary: 'Nvidia Q4 revenue surges 265% to $22.1B on AI chip demand, announces 10-for-1 stock split.',
    },
  ]

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
  ) {}

  async runBenchmark(model: string): Promise<BenchmarkResult[]> {
    this.logger.log(`Running benchmark for model: ${model}`)

    const results: BenchmarkResult[] = []

    const sentimentResult = await this.benchmarkSentiment(model)
    results.push(sentimentResult)

    const summaryResult = await this.benchmarkSummarization(model)
    results.push(summaryResult)

    const generalResult = await this.benchmarkGeneral(model)
    results.push(generalResult)

    const qaResult = await this.benchmarkQA(model)
    results.push(qaResult)

    for (const result of results) {
      await this.prisma.modelBenchmark.create({
        data: {
          model: result.model,
          task: result.task,
          accuracy: result.accuracy,
          latencyMs: result.latencyMs,
          tokensPerSec: result.tokensPerSec,
          memoryMB: result.memoryMB,
          score: result.score,
        },
      })
    }

    this.logger.log(`Benchmark complete for ${model}: ${results.length} tasks evaluated`)
    return results
  }

  async runAllBenchmarks(): Promise<BenchmarkResult[]> {
    const allResults: BenchmarkResult[] = []

    for (const model of this.benchmarkModels) {
      try {
        const results = await this.runBenchmark(model)
        allResults.push(...results)
      } catch (err: any) {
        this.logger.error(`Benchmark failed for ${model}: ${err.message}`)
        allResults.push({
          model,
          task: 'general',
          accuracy: null,
          latencyMs: -1,
          tokensPerSec: null,
          memoryMB: null,
          score: 0,
          runAt: new Date(),
        })
      }
    }

    return allResults
  }

  async getBestModel(task: string): Promise<string> {
    const results = await this.prisma.modelBenchmark.findMany({
      where: { task },
      orderBy: [
        { score: 'desc' },
        { runAt: 'desc' },
      ],
      take: 10,
    })

    if (results.length === 0) {
      return 'gemini-2.0-flash'
    }

    const modelScores: { [model: string]: { total: number; count: number } } = {}
    for (const r of results) {
      if (!modelScores[r.model]) {
        modelScores[r.model] = { total: 0, count: 0 }
      }
      modelScores[r.model].total += r.score
      modelScores[r.model].count++
    }

    let bestModel = results[0].model
    let bestAvg = 0

    for (const [model, data] of Object.entries(modelScores)) {
      const avg = data.total / data.count
      if (avg > bestAvg) {
        bestAvg = avg
        bestModel = model
      }
    }

    return bestModel
  }

  async getResults(model?: string, task?: string): Promise<BenchmarkResult[]> {
    const where: Record<string, unknown> = {}
    if (model) where.model = model
    if (task) where.task = task

    const results = await this.prisma.modelBenchmark.findMany({
      where,
      orderBy: { runAt: 'desc' },
      take: 100,
    })

    return results.map((r) => ({
      model: r.model,
      task: r.task,
      accuracy: r.accuracy,
      latencyMs: r.latencyMs,
      tokensPerSec: r.tokensPerSec,
      memoryMB: r.memoryMB,
      score: r.score,
      runAt: r.runAt,
    }))
  }

  private async benchmarkSentiment(model: string): Promise<BenchmarkResult> {
    const startTime = Date.now()
    let correct = 0
    let totalTokens = 0

    for (const testCase of this.sentimentTestCases) {
      const prompt = `Classify the sentiment of this financial news headline as positive, negative, or neutral. Respond with only one word.

Text: ${testCase.text}

Sentiment:`

      try {
        const response = await this.gemini.generate(prompt, { temperature: 0.1, maxTokens: 50 })
        const predicted = this.parseSentiment(response)
        if (predicted === testCase.expectedLabel) {
          correct++
        }
        totalTokens += response.split(/\s+/).length
      } catch {
      }
    }

    const latencyMs = (Date.now() - startTime) / this.sentimentTestCases.length
    const accuracy = correct / this.sentimentTestCases.length
    const tokensPerSec = totalTokens / ((Date.now() - startTime) / 1000)

    const score = accuracy * 70 + Math.min(30, 30 - latencyMs / 100)

    return {
      model,
      task: 'sentiment',
      accuracy,
      latencyMs,
      tokensPerSec,
      memoryMB: null,
      score: Math.max(0, Math.min(100, score)),
      runAt: new Date(),
    }
  }

  private async benchmarkSummarization(model: string): Promise<BenchmarkResult> {
    const startTime = Date.now()
    let totalRouge = 0

    for (const testCase of this.summarizationTestCases) {
      const prompt = `Summarize the following financial news article in one sentence:

${testCase.text}

Summary:`

      try {
        const response = await this.gemini.generate(prompt, { temperature: 0.1, maxTokens: 100 })
        const rougeScore = this.computeRougeL(response, testCase.referenceSummary)
        totalRouge += rougeScore
      } catch {
      }
    }

    const latencyMs = (Date.now() - startTime) / this.summarizationTestCases.length
    const avgRouge = totalRouge / this.summarizationTestCases.length

    const score = avgRouge * 100

    return {
      model,
      task: 'summarization',
      accuracy: avgRouge,
      latencyMs,
      tokensPerSec: null,
      memoryMB: null,
      score: Math.max(0, Math.min(100, score)),
      runAt: new Date(),
    }
  }

  private async benchmarkGeneral(model: string): Promise<BenchmarkResult> {
    const prompt = 'Explain what a P/E ratio is and how investors use it in 3 sentences.'

    const startTime = Date.now()
    try {
      const response = await this.gemini.generate(prompt, { temperature: 0.1, maxTokens: 150 })
      const latencyMs = Date.now() - startTime
      const tokenCount = response.split(/\s+/).length
      const tokensPerSec = tokenCount / (latencyMs / 1000)

      const hasContent = response.length > 50 && response.toLowerCase().includes('price') && response.toLowerCase().includes('earnings')
      const score = hasContent ? Math.max(50, 100 - latencyMs / 50) : 20

      return {
        model,
        task: 'general',
        accuracy: hasContent ? 1 : 0,
        latencyMs,
        tokensPerSec,
        memoryMB: null,
        score: Math.max(0, Math.min(100, score)),
        runAt: new Date(),
      }
    } catch (err: any) {
      return {
        model,
        task: 'general',
        accuracy: 0,
        latencyMs: -1,
        tokensPerSec: null,
        memoryMB: null,
        score: 0,
        runAt: new Date(),
      }
    }
  }

  private async benchmarkQA(model: string): Promise<BenchmarkResult> {
    const qaCases = [
      {
        question: 'What does the Federal Reserve do when it raises interest rates?',
        keywords: ['borrowing', 'cost', 'economic', 'inflation', 'slow'],
      },
      {
        question: 'What is a stock split and why do companies do it?',
        keywords: ['shares', 'price', 'affordable', 'investors', 'split'],
      },
      {
        question: 'What is the difference between a bull market and a bear market?',
        keywords: ['rising', 'falling', 'optimism', 'pessimism', 'decline'],
      },
    ]

    const startTime = Date.now()
    let totalScore = 0

    for (const qa of qaCases) {
      const prompt = `Answer this finance question concisely in 2-3 sentences:

${qa.question}

Answer:`

      try {
        const response = await this.gemini.generate(prompt, { temperature: 0.1, maxTokens: 150 })
        const responseLower = response.toLowerCase()
        const matchedKeywords = qa.keywords.filter((kw) => responseLower.includes(kw)).length
        const keywordScore = matchedKeywords / qa.keywords.length
        totalScore += keywordScore
      } catch {
      }
    }

    const latencyMs = (Date.now() - startTime) / qaCases.length
    const avgScore = totalScore / qaCases.length

    return {
      model,
      task: 'qa',
      accuracy: avgScore,
      latencyMs,
      tokensPerSec: null,
      memoryMB: null,
      score: Math.max(0, Math.min(100, avgScore * 100)),
      runAt: new Date(),
    }
  }

  private parseSentiment(response: string): 'positive' | 'negative' | 'neutral' {
    const lower = response.toLowerCase().trim()
    if (lower.includes('positive')) return 'positive'
    if (lower.includes('negative')) return 'negative'
    return 'neutral'
  }

  private computeRougeL(hypothesis: string, reference: string): number {
    const hWords = hypothesis.toLowerCase().split(/\s+/).filter((w) => w.length > 0)
    const rWords = reference.toLowerCase().split(/\s+/).filter((w) => w.length > 0)

    const m = hWords.length
    const n = rWords.length

    if (m === 0 || n === 0) return 0

    const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0))

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (hWords[i - 1] === rWords[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1] + 1
        } else {
          dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1])
        }
      }
    }

    const lcs = dp[m][n]
    const precision = lcs / m
    const recall = lcs / n

    if (precision + recall === 0) return 0

    const beta = 1.2
    const f1 = ((1 + beta * beta) * precision * recall) / (recall + beta * beta * precision)

    return f1
  }
}
