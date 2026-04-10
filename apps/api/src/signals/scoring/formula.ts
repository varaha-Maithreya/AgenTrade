export type SignalLabel =
  | 'STRONG_BUY'
  | 'BUY'
  | 'WATCH'
  | 'SELL'
  | 'STRONG_SELL'

export interface ScoringInputs {
  sentimentScore: number   // -1.0 to 1.0
  relevance:      number   // 0.0 to 1.0
  sourceTrust:    number   // 0.0 to 1.0
  novelty:        number   // 0.0 to 1.0
  velocity:       number   // 0.0 to 1.0
}

export interface SignalScore {
  score:      number
  label:      SignalLabel
  confidence: number
  explanation: string
  components: {
    sentiment:   number
    relevance:   number
    sourceTrust: number
    novelty:     number
    velocity:    number
  }
}

export function computeSignalScore(inputs: ScoringInputs): SignalScore {
  const { sentimentScore, relevance, sourceTrust, novelty, velocity } = inputs

  // Normalize sentiment from [-1,1] to [0,1]
  const s = (sentimentScore + 1) / 2

  // Weighted formula — all weights sum to 1.0
  const weighted =
    s          * 0.35 +
    relevance  * 0.20 +
    sourceTrust* 0.20 +
    novelty    * 0.15 +
    velocity   * 0.10

  const score = Math.round(weighted * 100)

  const label: SignalLabel =
    score >= 80 ? 'STRONG_BUY'  :
    score >= 65 ? 'BUY'         :
    score >= 45 ? 'WATCH'       :
    score >= 35 ? 'SELL'        :
                  'STRONG_SELL'

  // How many factors agree on direction?
  const positive = s > 0.5
  const factors = [s, relevance, sourceTrust, novelty, velocity]
  const agreeing = factors.filter(f => positive ? f > 0.5 : f <= 0.5).length
  const confidence = Math.round((agreeing / factors.length) * 100) / 100

  const direction = sentimentScore > 0.1 ? 'positive' :
                    sentimentScore < -0.1 ? 'negative' : 'neutral'

  const explanation =
    `Sentiment ${direction} (${(s * 100).toFixed(0)}%). ` +
    `Relevance ${(relevance * 100).toFixed(0)}%. ` +
    `Source trust ${(sourceTrust * 100).toFixed(0)}%. ` +
    `Novelty ${(novelty * 100).toFixed(0)}%. ` +
    `Velocity ${(velocity * 100).toFixed(0)}%.`

  return {
    score, label, confidence, explanation,
    components: {
      sentiment: s, relevance, sourceTrust, novelty, velocity,
    },
  }
}

// Starting trust scores per source — improves over time via SignalHistory
export function getSourceTrust(sourceName: string): number {
  const scores: Record<string, number> = {
    'Reuters':                0.92,
    'Bloomberg':              0.91,
    'Financial Times':        0.90,
    'Wall Street Journal':    0.90,
    'Associated Press':       0.88,
    'CNBC':                   0.85,
    'MarketWatch':            0.82,
    'Finnhub':                0.78,
    'Seeking Alpha':          0.72,
  }
  return scores[sourceName] ?? 0.70
}