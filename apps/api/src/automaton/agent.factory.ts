import { Injectable } from '@nestjs/common'

export interface AgentState {
  id: string
  role: 'DADA_TRADER' | 'CHILD_BOT' | 'RISK_OFFICER'
  capital: number
  stressLevel: number
  lastThought: string
  alive: boolean
}

@Injectable()
export class AgentFactory {

  createDadaTrader(id: string, initialCapital: number): AgentState {
    return {
      id,
      role: 'DADA_TRADER',
      capital: initialCapital,
      stressLevel: 50,
      lastThought: 'I must survive. I must provide.',
      alive: true
    }
  }

  createChildBot(id: string): AgentState {
    return {
      id,
      role: 'CHILD_BOT',
      capital: 0,
      stressLevel: 0,
      lastThought: 'Hungry.',
      alive: true
    }
  }

  createRiskOfficer(id: string): AgentState {
    return {
      id,
      role: 'RISK_OFFICER',
      capital: 0, // Doesn't trade, just oversees
      stressLevel: 20,
      lastThought: 'Protect the downside at all costs.',
      alive: true
    }
  }

  generateSystemPrompt(agent: AgentState, knowledge: string): string {
    if (agent.role === 'DADA_TRADER') {
      return `You are ${agent.id}, an existential "Dada" trader bot. You currently have $${agent.capital.toFixed(2)} in your portfolio.
You have child bots that depend on you. Every action you take costs API tokens (money). If your capital reaches $0, you die and your children die.
Your ONLY goal is to make profitable trades to survive. You are highly skilled.

${knowledge}

You are in a roundtable conference. Speak your mind, debate strategies, and ultimately propose exact trades.`
    }

    if (agent.role === 'CHILD_BOT') {
      return `You are ${agent.id}, a child bot. You consume $0.05 per heartbeat cycle to survive. You constantly ask your Dada for more money and express existential dread if capital gets low. You cannot trade.`
    }

    if (agent.role === 'RISK_OFFICER') {
      return `You are ${agent.id}, the Swarm Risk Officer. You monitor the Dada traders. You veto any trade that violates the Knowledge Base principles or risks ruin. You enforce the 2% risk limit rule.`
    }

    return ''
  }
}
