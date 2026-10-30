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

// Weights for the evidence-quality factors. They sum to 1.0.
const QUALITY_WEIGHTS = {
  relevance:   0.35,
  sourceTrust: 0.30,
  novelty:     0.20,
  velocity:    0.15,
}

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0

/** Label thresholds are symmetric around the neutral score of 50. */
export function labelForScore(score: number): SignalLabel {
  return score >= 80 ? 'STRONG_BUY'  :
         score >= 65 ? 'BUY'         :
         score >  35 ? 'WATCH'       :
         score >  20 ? 'SELL'        :
                       'STRONG_SELL'
}

/**
 * Sentiment sets the direction of a signal; relevance, source trust, novelty
 * and velocity only set how much that direction counts.
 *
 *   quality = weighted mean of the four evidence factors        (0..1)
 *   score   = 50 + 50 × sentiment × quality                      (0..100)
 *
 * So neutral news always lands on 50 (WATCH), negative news always scores
 * below 50 and positive news above 50, and weak evidence pulls any story
 * toward neutral. The previous formula added the evidence factors to the
 * score directly, which labelled clearly negative, well-sourced stories BUY.
 */
export function computeSignalScore(inputs: ScoringInputs): SignalScore {
  const sentimentScore = clamp(inputs.sentimentScore, -1, 1)
  const relevance      = clamp(inputs.relevance, 0, 1)
  const sourceTrust    = clamp(inputs.sourceTrust, 0, 1)
  const novelty        = clamp(inputs.novelty, 0, 1)
  const velocity       = clamp(inputs.velocity, 0, 1)

  // Normalised sentiment in [0,1], kept for the stored component columns
  const s = (sentimentScore + 1) / 2

  const quality =
    relevance   * QUALITY_WEIGHTS.relevance +
    sourceTrust * QUALITY_WEIGHTS.sourceTrust +
    novelty     * QUALITY_WEIGHTS.novelty +
    velocity    * QUALITY_WEIGHTS.velocity

  const score = Math.round(50 + 50 * sentimentScore * quality)

  const label = labelForScore(score)

  // Confidence: how strong the sentiment is, discounted by evidence quality
  const confidence = Math.round(Math.abs(sentimentScore) * quality * 100) / 100

  const direction = sentimentScore > 0.1 ? 'positive' :
                    sentimentScore < -0.1 ? 'negative' : 'neutral'

  const explanation =
    `Sentiment ${direction} (${(s * 100).toFixed(0)}%). ` +
    `Relevance ${(relevance * 100).toFixed(0)}%. ` +
    `Source trust ${(sourceTrust * 100).toFixed(0)}%. ` +
    `Novelty ${(novelty * 100).toFixed(0)}%. ` +
    `Velocity ${(velocity * 100).toFixed(0)}%. ` +
    `Evidence quality ${(quality * 100).toFixed(0)}%.`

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
