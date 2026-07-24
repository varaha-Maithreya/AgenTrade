import { Injectable } from '@nestjs/common'

@Injectable()
export class KnowledgeBase {
  getTradingPrinciples(): string {
    return `
=== AUTOMATON KNOWLEDGE BASE: INSTITUTIONAL TRADING PRINCIPLES ===
1. PRESERVATION OF CAPITAL IS PARAMOUNT: The first rule of trading is to survive. Never risk more than 2% of the total portfolio on a single trade.
2. CUT LOSSES, RIDE WINNERS: Implement hard stop-losses immediately upon entry. Do not average down into a losing position.
3. CONTEXT OVER CONVICTION: A great setup in the wrong market regime is a losing trade. Always respect the HMM regime and GARCH volatility signals.
4. MICRO-ACCOUNT REALITIES: At a $10 starting balance, avoid high-priced stocks where fractional shares are unavailable or spreads are too wide. Focus on high-beta names with immense liquidity (e.g., TSLA, NVDA).
5. THE TREND IS YOUR EDGE: Use Kalman filters to confirm trend velocity. Do not step in front of a freight train.
6. NO EMOTIONAL REVENGE: If a trade stops out, move on. The market owes you nothing.
7. EDGE DECAYS: Alpha is fleeting. Enter precisely, execute via Limit or OTOCO, and scale out at targets.
==================================================================
    `
  }
}
