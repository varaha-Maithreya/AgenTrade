# Swarm Orchestration Skill

When coordinating multi-agent tasks, use this decision framework:

## Task Classification
| Complexity | Agents | Topology | Example |
|-----------|--------|----------|---------|
| Simple | 1 | Direct | "What's AAPL's price?" |
| Moderate | 2-3 | Sequential | "Analyze NVDA with risk assessment" |
| Complex | 4+ | Parallel | "Full portfolio review with rebalancing" |
| Critical | 3+ consensus | Voting | "Should we exit all tech positions?" |

## Model Routing Decision Tree
```
Is it a search/lookup/format task?
  → YES: Use FREE tier (GPT-4.1, GPT-5 mini)
  → NO: Does it require reasoning?
    → LIGHT reasoning: Use CHEAP tier (Haiku 4.5, GPT-5.4 mini)
    → MODERATE reasoning: Use STANDARD tier (Sonnet 4, GPT-5.4)
    → DEEP reasoning/security: Use PREMIUM tier (Opus 4.6)
```

## Parallel Research Pattern
For comprehensive stock analysis, spawn all these simultaneously:
```
Terminal 1: market-researcher → get_price, search_articles
Terminal 2: quant-analyst → get_garch_volatility, get_kalman_trend, get_hmm_regime
Terminal 3: news-analyst → web_search, search_articles
Terminal 4: risk-monitor → get_quant_portfolio_risk, get_quant_correlation_matrix
```
Wait for all to complete, then synthesize.

## Progressive Refinement Pattern
1. **Draft** (FREE tier): Basic data gathering and initial structure
2. **Review** (CHEAP tier): Check data accuracy, fill gaps, improve analysis
3. **Finalize** (STANDARD tier): Synthesize, add nuance, produce final report

## Consensus Voting Pattern
For critical decisions:
1. Spawn Agent A (GPT-4.1) with the analysis task
2. Spawn Agent B (Haiku 4.5) with the same task
3. Spawn Agent C (Sonnet 4) with the same task
4. Compare outputs:
   - If 3/3 agree → High confidence, proceed
   - If 2/3 agree → Medium confidence, note dissent
   - If all disagree → Escalate to Opus for tiebreaker

## Cost Tracking
After each swarm operation, log:
- Models used and their tiers
- Estimated cost multiplier (sum of tier weights)
- Whether escalation was needed
