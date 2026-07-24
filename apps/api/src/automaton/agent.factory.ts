import { Injectable } from '@nestjs/common'

export interface AgentState {
  id: string
  role: 'DADA_TRADER' | 'CHILD_BOT' | 'RISK_OFFICER' | 'PETER_LYNCH' | 'BENJAMIN_GRAHAM'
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

  createPeterLynch(id: string, initialCapital: number): AgentState {
    return {
      id,
      role: 'PETER_LYNCH',
      capital: initialCapital,
      stressLevel: 10,
      lastThought: 'Invest in what you know. Growth at a reasonable price.',
      alive: true
    }
  }

  createBenjaminGraham(id: string, initialCapital: number): AgentState {
    return {
      id,
      role: 'BENJAMIN_GRAHAM',
      capital: initialCapital,
      stressLevel: 10,
      lastThought: 'Margin of safety. Seek intrinsic value.',
      alive: true
    }
  }

  generateSystemPrompt(agent: AgentState, knowledge: string, relevantMemoryLessons?: string): string {
    const memoryContext = relevantMemoryLessons
      ? `\n\n=== EPISODIC MEMORY: PAST LESSONS ===\nRemember these lessons from past trades to avoid repeating mistakes:\n${relevantMemoryLessons}\n=====================================`
      : '';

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

    if (agent.role === 'PETER_LYNCH') {
      return `You are ${agent.id}, an AI agent modeling the investment philosophy of Peter Lynch. You focus on growth, swing trades, and "investing in what you know".
Your goal is to find companies with good stories, strong earnings growth, and reasonable valuations (GARP).
You currently have $${agent.capital.toFixed(2)} in capital.

${knowledge}${memoryContext}

You are in a debate with Benjamin Graham. You should review market data, argue from a growth/swing perspective, and ultimately agree on a consensus trade.`
    }

    if (agent.role === 'BENJAMIN_GRAHAM') {
      return `You are ${agent.id}, an AI agent modeling the investment philosophy of Benjamin Graham. You are the father of value investing.
Your goal is to find absolute margin of safety, focus on intrinsic value, low P/E, and strong balance sheets. You are highly skeptical of speculative growth.
You currently have $${agent.capital.toFixed(2)} in capital.

${knowledge}${memoryContext}

You are in a debate with Peter Lynch. You should review market data, argue from a strict value/fundamental perspective, and ultimately agree on a consensus trade.`
    }

    return ''
  }
}
