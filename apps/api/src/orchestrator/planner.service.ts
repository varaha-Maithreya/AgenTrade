import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { GeminiService } from '../llm/gemini.service'

export interface PlanStep {
  order: number
  task: string
  agent: string
  dependsOn: number[]
  status: 'pending' | 'running' | 'completed' | 'failed'
}

export interface Plan {
  id: string
  query: string
  steps: PlanStep[]
  createdAt: Date
  status: 'draft' | 'executing' | 'completed' | 'failed'
}

export interface Reflection {
  score: number
  strengths: string[]
  weaknesses: string[]
  improvements: string[]
}

export interface PlanExecutionResult {
  plan: Plan
  results: { step: PlanStep; output: string }[]
  reflection: Reflection
  finalAnswer: string
}

interface CachedPlan {
  query: string
  plan: Plan
  similarity: number
}

@Injectable()
export class PlannerService {
  private readonly logger = new Logger(PlannerService.name)
  private readonly reflectionThreshold = 60

  private readonly agentRegistry: Record<string, string> = {
    researcher: 'Gathers data and information from multiple sources',
    analyst: 'Analyzes data and identifies patterns',
    risk_manager: 'Assesses risks and potential downsides',
    strategist: 'Develops strategic recommendations',
    reviewer: 'Reviews and validates findings',
  }

  private readonly planPatterns: { pattern: RegExp; plan: Omit<Plan, 'id' | 'createdAt' | 'query'> }[] = [
    {
      pattern: /(?:analyze|analysis|research)\s+(?:the\s+)?(?:stock|company|ticker)?\s*:??\s*(\w+)/i,
      plan: {
        status: 'draft',
        steps: [
          { order: 1, task: 'Gather current price, technical indicators, and recent news', agent: 'researcher', dependsOn: [], status: 'pending' },
          { order: 2, task: 'Analyze technical patterns and trend signals', agent: 'analyst', dependsOn: [1], status: 'pending' },
          { order: 3, task: 'Assess downside risks and portfolio impact', agent: 'risk_manager', dependsOn: [1], status: 'pending' },
          { order: 4, task: 'Synthesize findings into actionable recommendation', agent: 'strategist', dependsOn: [2, 3], status: 'pending' },
        ],
      },
    },
    {
      pattern: /(?:compare|comparison|versus|vs)\s+(\w+)\s+(?:and|vs\.?|versus)\s+(\w+)/i,
      plan: {
        status: 'draft',
        steps: [
          { order: 1, task: 'Gather data for both companies: price, fundamentals, technicals', agent: 'researcher', dependsOn: [], status: 'pending' },
          { order: 2, task: 'Compare financial metrics and growth trajectories', agent: 'analyst', dependsOn: [1], status: 'pending' },
          { order: 3, task: 'Evaluate relative risk profiles', agent: 'risk_manager', dependsOn: [1], status: 'pending' },
          { order: 4, task: 'Provide comparative recommendation with rationale', agent: 'strategist', dependsOn: [2, 3], status: 'pending' },
        ],
      },
    },
    {
      pattern: /(?:portfolio|holdings|position)/i,
      plan: {
        status: 'draft',
        steps: [
          { order: 1, task: 'Retrieve current portfolio holdings and allocations', agent: 'researcher', dependsOn: [], status: 'pending' },
          { order: 2, task: 'Analyze portfolio diversification and concentration risk', agent: 'risk_manager', dependsOn: [1], status: 'pending' },
          { order: 3, task: 'Identify rebalancing opportunities', agent: 'strategist', dependsOn: [2], status: 'pending' },
        ],
      },
    },
    {
      pattern: /(?:risk|danger|concern|worst\s*case|downside)/i,
      plan: {
        status: 'draft',
        steps: [
          { order: 1, task: 'Identify all relevant risk factors', agent: 'researcher', dependsOn: [], status: 'pending' },
          { order: 2, task: 'Quantify risk exposure and probability', agent: 'risk_manager', dependsOn: [1], status: 'pending' },
          { order: 3, task: 'Develop risk mitigation strategies', agent: 'strategist', dependsOn: [2], status: 'pending' },
        ],
      },
    },
  ]

  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
  ) {}

  async createPlan(query: string): Promise<Plan> {
    const similarPlan = await this.findSimilarPlan(query)
    if (similarPlan) {
      this.logger.log(`Reusing similar plan for query: ${query}`)
      return {
        ...similarPlan,
        id: this.generateId(),
        query,
        createdAt: new Date(),
        status: 'draft',
        steps: similarPlan.steps.map((s) => ({ ...s, status: 'pending' as const })),
      }
    }

    const patternPlan = this.matchPattern(query)
    if (patternPlan) {
      this.logger.log(`Pattern-matched plan for query: ${query}`)
      return {
        ...patternPlan,
        id: this.generateId(),
        query,
        createdAt: new Date(),
      }
    }

    return this.generatePlanWithLLM(query)
  }

  async executePlan(plan: Plan): Promise<{ step: PlanStep; output: string }[]> {
    const results: { step: PlanStep; output: string }[] = []
    const completedSteps = new Set<number>()

    plan.status = 'executing'

    const sortedSteps = [...plan.steps].sort((a, b) => a.order - b.order)

    for (const step of sortedSteps) {
      const depsMet = step.dependsOn.every((dep) => completedSteps.has(dep))
      if (!depsMet) {
        step.status = 'failed'
        this.logger.error(`Step ${step.order} dependencies not met: ${step.dependsOn}`)
        continue
      }

      step.status = 'running'
      this.logger.log(`Executing step ${step.order}: ${step.task} (agent: ${step.agent})`)

      try {
        const output = await this.executeStep(step, plan.query)
        step.status = 'completed'
        completedSteps.add(step.order)
        results.push({ step: { ...step }, output })
      } catch (err: any) {
        step.status = 'failed'
        this.logger.error(`Step ${step.order} failed: ${err.message}`)
        results.push({ step: { ...step }, output: `Error: ${err.message}` })
      }
    }

    plan.status = results.every((r) => r.step.status === 'completed') ? 'completed' : 'failed'
    return results
  }

  async reflect(plan: Plan, result: string): Promise<Reflection> {
    const reflection = await this.reflectWithLLM(plan.query, result)

    await this.prisma.agentReflection.create({
      data: {
        query: plan.query,
        plan: JSON.stringify({
          steps: plan.steps.map((s) => ({ order: s.order, task: s.task, agent: s.agent })),
          status: plan.status,
        }),
        result: JSON.stringify({
          stepsCompleted: plan.steps.filter((s) => s.status === 'completed').length,
          totalSteps: plan.steps.length,
        }),
        score: reflection.score,
        strengths: JSON.stringify(reflection.strengths),
        weaknesses: JSON.stringify(reflection.weaknesses),
        improvements: JSON.stringify(reflection.improvements),
        retried: reflection.score < this.reflectionThreshold,
      },
    })

    return reflection
  }

  async findSimilarPlan(query: string): Promise<Plan | null> {
    const recentPlans = await this.prisma.agentReflection.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    })

    const queryWords = new Set(query.toLowerCase().split(/\s+/).filter((w) => w.length > 3))

    let bestMatch: CachedPlan | null = null
    let bestSimilarity = 0

    for (const record of recentPlans) {
      const recordWords = new Set(record.query.toLowerCase().split(/\s+/).filter((w) => w.length > 3))

      const intersection = [...queryWords].filter((w) => recordWords.has(w)).length
      const union = new Set([...queryWords, ...recordWords]).size
      const similarity = union > 0 ? intersection / union : 0

      if (similarity > 0.5 && similarity > bestSimilarity) {
        bestSimilarity = similarity
        try {
          const planData = JSON.parse(record.plan)
          bestMatch = {
            query: record.query,
            plan: {
              id: record.id,
              query: record.query,
              steps: planData.steps || [],
              createdAt: record.createdAt,
              status: 'draft',
            },
            similarity,
          }
        } catch {
        }
      }
    }

    return bestMatch ? bestMatch.plan : null
  }

  async savePlan(query: string, plan: Plan): Promise<void> {
    const reflection = await this.reflect(plan, 'Plan executed successfully')

    await this.prisma.agentReflection.create({
      data: {
        query,
        plan: JSON.stringify({
          steps: plan.steps.map((s) => ({ order: s.order, task: s.task, agent: s.agent })),
          status: plan.status,
        }),
        result: JSON.stringify({ status: 'cached' }),
        score: reflection.score,
        strengths: JSON.stringify(reflection.strengths),
        weaknesses: JSON.stringify(reflection.weaknesses),
        improvements: JSON.stringify(reflection.improvements),
        retried: false,
      },
    })

    this.logger.log(`Saved plan to cache for query: ${query}`)
  }

  async getRecentPlans(limit: number = 20): Promise<Plan[]> {
    const reflections = await this.prisma.agentReflection.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    })

    return reflections.map((r) => {
      try {
        const planData = JSON.parse(r.plan)
        return {
          id: r.id,
          query: r.query,
          steps: planData.steps || [],
          createdAt: r.createdAt,
          status: planData.status || 'unknown',
        }
      } catch {
        return {
          id: r.id,
          query: r.query,
          steps: [],
          createdAt: r.createdAt,
          status: 'unknown',
        }
      }
    })
  }

  private matchPattern(query: string): Omit<Plan, 'id' | 'query' | 'createdAt'> | null {
    for (const { pattern, plan } of this.planPatterns) {
      if (pattern.test(query)) {
        return {
          ...plan,
          steps: plan.steps.map((s) => ({ ...s })),
        }
      }
    }
    return null
  }

  private async generatePlanWithLLM(query: string): Promise<Plan> {
    const agentList = Object.entries(this.agentRegistry)
      .map(([name, desc]) => `- ${name}: ${desc}`)
      .join('\n')

    const prompt = `You are a task planner for a financial analysis system. Break down the following user query into 2-4 sequential steps.

Available agents:
${agentList}

User query: ${query}

Respond with a JSON array of steps. Each step should have:
- order: step number (1, 2, 3...)
- task: description of what to do
- agent: which agent should do it (from the list above)
- dependsOn: array of step orders this depends on (empty for first step)

Example format:
[{"order":1,"task":"Gather data","agent":"researcher","dependsOn":[]},{"order":2,"task":"Analyze","agent":"analyst","dependsOn":[1]}]

Return ONLY the JSON array, nothing else.`

    try {
      const response = await this.gemini.generate(prompt, { temperature: 0.2, maxTokens: 1000 })
      const steps = this.parsePlanSteps(response)

      if (steps.length > 0) {
        return {
          id: this.generateId(),
          query,
          steps: steps.map((s) => ({
            ...s,
            status: 'pending' as const,
          })),
          createdAt: new Date(),
          status: 'draft',
        }
      }
    } catch (err: any) {
      this.logger.error(`LLM plan generation failed: ${err.message}`)
    }

    return this.createGenericPlan(query)
  }

  private createGenericPlan(query: string): Plan {
    return {
      id: this.generateId(),
      query,
      steps: [
        { order: 1, task: 'Gather relevant data and information', agent: 'researcher', dependsOn: [], status: 'pending' },
        { order: 2, task: 'Analyze the collected data', agent: 'analyst', dependsOn: [1], status: 'pending' },
        { order: 3, task: 'Provide final answer and recommendation', agent: 'strategist', dependsOn: [2], status: 'pending' },
      ],
      createdAt: new Date(),
      status: 'draft',
    }
  }

  private async executeStep(step: PlanStep, originalQuery: string): Promise<string> {
    const agentPrompts: Record<string, string> = {
      researcher: `You are a financial data researcher. For the query "${originalQuery}", your task is: ${step.task}.

Provide the relevant data, metrics, and facts. Be specific with numbers and dates.`,

      analyst: `You are a financial analyst. For the query "${originalQuery}", your task is: ${step.task}.

Analyze the data and identify key patterns, trends, and signals.`,

      risk_manager: `You are a risk manager. For the query "${originalQuery}", your task is: ${step.task}.

Identify risks, quantify exposure, and suggest risk mitigation strategies.`,

      strategist: `You are a financial strategist. For the query "${originalQuery}", your task is: ${step.task}.

Provide clear, actionable recommendations with rationale.`,

      reviewer: `You are a quality reviewer. For the query "${originalQuery}", your task is: ${step.task}.

Review the findings for accuracy, completeness, and consistency.`,
    }

    const prompt = agentPrompts[step.agent] || agentPrompts.analyst

    try {
      const response = await this.gemini.generate(prompt, { temperature: 0.3, maxTokens: 800 })
      return response
    } catch (err: any) {
      throw new Error(`Agent ${step.agent} failed: ${err.message}`)
    }
  }

  private async reflectWithLLM(query: string, result: string): Promise<Reflection> {
    const prompt = `You are a quality evaluator. Review the following analysis result and provide a structured assessment.

Original query: ${query}

Result: ${result.slice(0, 2000)}

Respond with a JSON object containing:
- score: overall quality score from 0 to 100
- strengths: array of 2-3 strengths
- weaknesses: array of 2-3 weaknesses
- improvements: array of 2-3 specific improvements

Example: {"score":75,"strengths":["Comprehensive data","Clear reasoning"],"weaknesses":["Missing risk analysis","No specific numbers"],"improvements":["Add risk assessment","Include specific price targets"]}

Return ONLY the JSON object, nothing else.`

    try {
      const response = await this.gemini.generate(prompt, { temperature: 0.2, maxTokens: 500 })
      const parsed = JSON.parse(this.extractJSON(response))

      return {
        score: Math.max(0, Math.min(100, parsed.score || 50)),
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths : ['Adequate response'],
        weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses : ['Could be improved'],
        improvements: Array.isArray(parsed.improvements) ? parsed.improvements : ['No specific improvements identified'],
      }
    } catch {
      return {
        score: 50,
        strengths: ['Response was generated'],
        weaknesses: ['Could not evaluate quality automatically'],
        improvements: ['Manual review recommended'],
      }
    }
  }

  private parsePlanSteps(response: string): PlanStep[] {
    try {
      const json = this.extractJSON(response)
      const parsed = JSON.parse(json)
      const steps = Array.isArray(parsed) ? parsed : parsed.steps || []

      return steps.map((s: Record<string, unknown>, idx: number) => ({
        order: s.order || idx + 1,
        task: s.task || `Step ${idx + 1}`,
        agent: s.agent || 'analyst',
        dependsOn: Array.isArray(s.dependsOn) ? s.dependsOn : [],
        status: 'pending' as const,
      }))
    } catch {
      return []
    }
  }

  private extractJSON(text: string): string {
    const start = text.indexOf('[')
    const end = text.lastIndexOf(']')
    if (start !== -1 && end !== -1 && end > start) {
      return text.slice(start, end + 1)
    }

    const startObj = text.indexOf('{')
    const endObj = text.lastIndexOf('}')
    if (startObj !== -1 && endObj !== -1 && endObj > startObj) {
      return text.slice(startObj, endObj + 1)
    }

    return text
  }

  private generateId(): string {
    return `plan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  }
}
