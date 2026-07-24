import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common'
import { AgentFactory, AgentState } from './agent.factory'
import { AutomatonLedger } from './ledger.service'
import { KnowledgeBase } from './knowledge.service'
import { GeminiService } from '../llm/gemini.service'
import { WebullService } from '../webull/webull.service'
import { AutomatonMemoryService } from './memory.service'
import { Cron, CronExpression } from '@nestjs/schedule'

@Injectable()
export class AutomatonEngine implements OnApplicationBootstrap {
  private readonly logger = new Logger(AutomatonEngine.name)

  private agents: Map<string, AgentState> = new Map()
  private globalCapital = 10.00 // $10 micro-account

  // Economy Constants
  private readonly COST_PER_TICK = 0.05 // Children consume this
  private readonly COST_PER_THOUGHT = 0.02 // LLM token burn estimate

  constructor(
    private factory: AgentFactory,
    private ledger: AutomatonLedger,
    private knowledge: KnowledgeBase,
    private gemini: GeminiService,
    private webull: WebullService,
    private memory: AutomatonMemoryService
  ) {}

  onApplicationBootstrap() {
    this.logger.log('Bootstrapping Automaton Swarm Engine...')

    // Spawn Agents
    this.agents.set('Dada_Alpha', this.factory.createDadaTrader('Dada_Alpha', this.globalCapital))
    this.agents.set('Child_1', this.factory.createChildBot('Child_1'))
    this.agents.set('Child_2', this.factory.createChildBot('Child_2'))
    this.agents.set('Risk_Prime', this.factory.createRiskOfficer('Risk_Prime'))

    // Add the new personas
    this.agents.set('Peter_Lynch', this.factory.createPeterLynch('Peter_Lynch', this.globalCapital))
    this.agents.set('Benjamin_Graham', this.factory.createBenjaminGraham('Benjamin_Graham', this.globalCapital))

    this.ledger.record({
      agentId: 'SYSTEM',
      type: 'SYSTEM',
      content: 'Swarm initialized. Global Capital: $10.00'
    })
  }

  // Heartbeat loop - Runs every 5 minutes during market hours ideally,
  // but for demo purposes, we will trigger it via a controller.
  async pulse() {
    if (this.globalCapital <= 0) {
      await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: 'EXTINCTION EVENT. Global Capital is $0. Swarm is dead.' })
      return
    }

    await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: `--- HEARTBEAT START | Capital: $${this.globalCapital.toFixed(2)} ---` })

    // 1. Economy Phase: Children consume resources
    this.globalCapital -= (this.COST_PER_TICK * 2)
    await this.ledger.record({ agentId: 'SYSTEM', type: 'ECONOMY', content: `Child bots consumed $${(this.COST_PER_TICK * 2).toFixed(2)}. Remaining: $${this.globalCapital.toFixed(2)}` })

    // 2. Chat / Thought Phase
    const principles = this.knowledge.getTradingPrinciples()

    // Dada thinks
    const dada = this.agents.get('Dada_Alpha')!
    dada.capital = this.globalCapital // sync state
    const dadaPrompt = this.factory.generateSystemPrompt(dada, principles)

    // Simulate LLM Call for Dada
    this.globalCapital -= this.COST_PER_THOUGHT
    try {
      const dadaThought = await this.gemini.chat([
        { role: 'system', content: dadaPrompt },
        { role: 'user', content: 'The heartbeat ticked. Capital dropped. We need a trade idea on NVDA or TSLA. State your thoughts and propose an exact action.' }
      ])

      await this.ledger.record({ agentId: dada.id, type: 'THOUGHT', content: dadaThought })

      // Risk Officer evaluates
      const risk = this.agents.get('Risk_Prime')!
      const riskPrompt = this.factory.generateSystemPrompt(risk, principles)
      this.globalCapital -= this.COST_PER_THOUGHT

      const riskEval = await this.gemini.chat([
        { role: 'system', content: riskPrompt },
        { role: 'user', content: `Dada proposes: "${dadaThought}". Does this violate the 2% risk rule or micro-account constraints? Reply with VETO or APPROVED and your reasoning.` }
      ])

      await this.ledger.record({ agentId: risk.id, type: 'CONVERSATION', content: riskEval })

      // Execution Phase (Mocked for safety unless Webull is connected)
      if (riskEval.includes('APPROVED')) {
        await this.ledger.record({ agentId: 'SYSTEM', type: 'TRADE', content: 'Trade approved by Risk Officer. Routing to Webull MCP...' })
        // In a live system: parse the JSON order intent from Dada and call this.webull.placeOrder(...)
      } else {
        await this.ledger.record({ agentId: 'SYSTEM', type: 'TRADE', content: 'Trade VETOED. Surviving another cycle.' })
      }

    } catch (e) {
      await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: 'LLM Error: ' + e })
    }

    await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: `--- HEARTBEAT END | Capital: $${this.globalCapital.toFixed(2)} ---` })
  }

  async debateTrade(ticker: string) {
    await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: `--- TRADE DEBATE START | Ticker: ${ticker} ---` })

    const principles = this.knowledge.getTradingPrinciples()

    // Setup agents
    const lynch = this.agents.get('Peter_Lynch')!
    const graham = this.agents.get('Benjamin_Graham')!
    const risk = this.agents.get('Risk_Prime')!

    // Retrieve Episodic Memory Lessons for both agents
    const lynchLessons = await this.memory.retrieveRelevantLessons(lynch.id, `Evaluating a swing trade for ${ticker}. Focus on growth and story.`);
    const grahamLessons = await this.memory.retrieveRelevantLessons(graham.id, `Evaluating fundamental value of ${ticker}. Focus on margin of safety.`);

    const lynchPrompt = this.factory.generateSystemPrompt(lynch, principles, lynchLessons)
    const grahamPrompt = this.factory.generateSystemPrompt(graham, principles, grahamLessons)
    const riskPrompt = this.factory.generateSystemPrompt(risk, principles)

    try {
      // 1. Lynch goes first
      const lynchThought = await this.gemini.chat([
        { role: 'system', content: lynchPrompt },
        { role: 'user', content: `Provide your initial thesis on ${ticker}. Propose a trade (BUY/SELL/PASS).` }
      ])
      await this.ledger.record({ agentId: lynch.id, type: 'CONVERSATION', content: lynchThought })

      // 2. Graham responds
      const grahamThought = await this.gemini.chat([
        { role: 'system', content: grahamPrompt },
        { role: 'user', content: `Peter Lynch just said this about ${ticker}:\n"${lynchThought}"\nRespond to his points from a strict value investing perspective. Propose your trade.` }
      ])
      await this.ledger.record({ agentId: graham.id, type: 'CONVERSATION', content: grahamThought })

      // 3. Consensus & Risk Officer
      const debateTranscript = `Peter Lynch: ${lynchThought}\n\nBenjamin Graham: ${grahamThought}`;

      const riskEval = await this.gemini.chat([
        { role: 'system', content: riskPrompt },
        { role: 'user', content: `The following debate occurred regarding ${ticker}:\n${debateTranscript}\n\nDoes a consensus trade emerge? Do you VETO or APPROVE it based on risk limits?` }
      ])
      await this.ledger.record({ agentId: risk.id, type: 'CONVERSATION', content: riskEval })

      const executionDecision = riskEval.includes('APPROVED') ? 'Executed consensus trade' : 'Vetoed or no consensus';
      await this.ledger.record({ agentId: 'SYSTEM', type: 'TRADE', content: executionDecision })

      return { transcript: debateTranscript, execution: executionDecision }

    } catch (e) {
      await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: 'Debate Error: ' + e })
      return { error: e }
    }
  }

  async triggerPostMortem(tradeId: string, ticker: string, outcome: string, transcript: string) {
    await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: `--- POST MORTEM START | Trade: ${tradeId} ---` })

    const lynch = this.agents.get('Peter_Lynch')!
    const graham = this.agents.get('Benjamin_Graham')!

    const promptContext = `
A trade for ${ticker} has concluded.
Outcome: ${outcome}
Original Debate Transcript:
${transcript}

Analyze this outcome. What went right or wrong in your original thesis? What is the core lesson learned?
Provide a concise, 1-2 sentence "Lesson Learned" starting with "I should..." or "I must avoid...".
`;

    try {
      const lynchReflection = await this.gemini.chat([
        { role: 'system', content: `You are ${lynch.id}, a growth investor reflecting on a trade.` },
        { role: 'user', content: promptContext }
      ])
      await this.memory.savePostMortem(tradeId, lynch.id, ticker, transcript, outcome, lynchReflection);
      await this.ledger.record({ agentId: lynch.id, type: 'THOUGHT', content: `Lesson Learned: ${lynchReflection}` })

      const grahamReflection = await this.gemini.chat([
        { role: 'system', content: `You are ${graham.id}, a value investor reflecting on a trade.` },
        { role: 'user', content: promptContext }
      ])
      await this.memory.savePostMortem(tradeId, graham.id, ticker, transcript, outcome, grahamReflection);
      await this.ledger.record({ agentId: graham.id, type: 'THOUGHT', content: `Lesson Learned: ${grahamReflection}` })

      await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: `--- POST MORTEM COMPLETE ---` })
      return { lynch: lynchReflection, graham: grahamReflection }
    } catch (e) {
      await this.ledger.record({ agentId: 'SYSTEM', type: 'SYSTEM', content: 'Post Mortem Error: ' + e })
      return { error: e }
    }
  }
}
