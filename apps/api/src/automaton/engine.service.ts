import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common'
import { AgentFactory, AgentState } from './agent.factory'
import { AutomatonLedger } from './ledger.service'
import { KnowledgeBase } from './knowledge.service'
import { GeminiService } from '../llm/gemini.service'
import { WebullService } from '../webull/webull.service'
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
    private webull: WebullService
  ) {}

  onApplicationBootstrap() {
    this.logger.log('Bootstrapping Automaton Swarm Engine...')

    // Spawn Agents
    this.agents.set('Dada_Alpha', this.factory.createDadaTrader('Dada_Alpha', this.globalCapital))
    this.agents.set('Child_1', this.factory.createChildBot('Child_1'))
    this.agents.set('Child_2', this.factory.createChildBot('Child_2'))
    this.agents.set('Risk_Prime', this.factory.createRiskOfficer('Risk_Prime'))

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
}
