/// <reference types="jest" />
import { computeSignalScore, getSourceTrust, ScoringInputs } from '../formula'

// ── helpers ──────────────────────────────────────────────────────────────────

function strongEvidence(sentimentScore: number): ScoringInputs {
  return { sentimentScore, relevance: 1.0, sourceTrust: 1.0, novelty: 1.0, velocity: 1.0 }
}

// Typical inputs for a well-sourced, relevant, fresh story
function reutersStory(sentimentScore: number): ScoringInputs {
  return { sentimentScore, relevance: 1.0, sourceTrust: getSourceTrust('Reuters'), novelty: 1.0, velocity: 1.0 }
}

// ── computeSignalScore ────────────────────────────────────────────────────────

describe('computeSignalScore', () => {
  describe('direction comes from sentiment', () => {
    it('never labels negative news as a buy, however strong the evidence', () => {
      for (const sentiment of [-0.1, -0.3, -0.5, -0.8, -1.0]) {
        const result = computeSignalScore(reutersStory(sentiment))
        expect(result.score).toBeLessThan(50)
        expect(['WATCH', 'SELL', 'STRONG_SELL']).toContain(result.label)
      }
    })

    it('scores a clearly negative Reuters story (-0.5) as SELL', () => {
      const result = computeSignalScore(reutersStory(-0.5))
      expect(result.score).toBe(26)
      expect(result.label).toBe('SELL')
    })

    it('scores neutral news as exactly 50 / WATCH regardless of evidence', () => {
      expect(computeSignalScore(strongEvidence(0)).score).toBe(50)
      expect(computeSignalScore(strongEvidence(0)).label).toBe('WATCH')
      expect(computeSignalScore({ sentimentScore: 0, relevance: 0.9, sourceTrust: 0.85, novelty: 0.8, velocity: 0.6 }).label).toBe('WATCH')
    })

    it('is symmetric: flipping the sentiment mirrors the score around 50', () => {
      const pos = computeSignalScore({ sentimentScore: 0.6, relevance: 0.6, sourceTrust: 0.7, novelty: 0.5, velocity: 0.4 })
      const neg = computeSignalScore({ sentimentScore: -0.6, relevance: 0.6, sourceTrust: 0.7, novelty: 0.5, velocity: 0.4 })
      expect(pos.score - 50).toBe(50 - neg.score)
    })

    it('pulls weakly-evidenced stories toward neutral', () => {
      const weak = computeSignalScore({ sentimentScore: 1.0, relevance: 0.1, sourceTrust: 0.1, novelty: 0.1, velocity: 0.1 })
      expect(weak.score).toBe(55)
      expect(weak.label).toBe('WATCH')
    })
  })

  describe('label thresholds', () => {
    it('returns STRONG_BUY / 100 for maximally positive, maximally evidenced news', () => {
      const result = computeSignalScore(strongEvidence(1))
      expect(result.score).toBe(100)
      expect(result.label).toBe('STRONG_BUY')
    })

    it('returns STRONG_SELL / 0 for maximally negative, maximally evidenced news', () => {
      const result = computeSignalScore(strongEvidence(-1))
      expect(result.score).toBe(0)
      expect(result.label).toBe('STRONG_SELL')
    })

    it('returns BUY for scores in [65, 79]', () => {
      // quality = 0.7*0.35 + 0.7*0.30 + 0.6*0.20 + 0.6*0.15 = 0.665 → 50 + 50*0.5*0.665 = 66.6 → 67
      const result = computeSignalScore({ sentimentScore: 0.5, relevance: 0.7, sourceTrust: 0.7, novelty: 0.6, velocity: 0.6 })
      expect(result.score).toBe(67)
      expect(result.label).toBe('BUY')
    })

    it('returns SELL for scores in (20, 35]', () => {
      const result = computeSignalScore({ sentimentScore: -0.5, relevance: 0.7, sourceTrust: 0.7, novelty: 0.6, velocity: 0.6 })
      expect(result.score).toBe(33)
      expect(result.label).toBe('SELL')
    })

    it('returns STRONG_SELL for scores at or below 20', () => {
      const result = computeSignalScore(reutersStory(-0.8))
      expect(result.score).toBeLessThanOrEqual(20)
      expect(result.label).toBe('STRONG_SELL')
    })
  })

  describe('score boundaries', () => {
    it('score is always in the range [0, 100], even for out-of-range inputs', () => {
      const cases: ScoringInputs[] = [
        strongEvidence(1),
        strongEvidence(-1),
        { sentimentScore: 5, relevance: 3, sourceTrust: 2, novelty: 9, velocity: 9 },
        { sentimentScore: -5, relevance: 3, sourceTrust: 2, novelty: 9, velocity: 9 },
        { sentimentScore: NaN, relevance: NaN, sourceTrust: 0.5, novelty: 0.5, velocity: 0.5 },
      ]
      for (const inputs of cases) {
        const { score } = computeSignalScore(inputs)
        expect(score).toBeGreaterThanOrEqual(0)
        expect(score).toBeLessThanOrEqual(100)
      }
    })
  })

  describe('confidence calculation', () => {
    it('is 1.0 for maximal sentiment with maximal evidence in either direction', () => {
      expect(computeSignalScore(strongEvidence(1)).confidence).toBe(1.0)
      expect(computeSignalScore(strongEvidence(-1)).confidence).toBe(1.0)
    })

    it('is 0 for neutral sentiment', () => {
      expect(computeSignalScore(strongEvidence(0)).confidence).toBe(0)
    })

    it('scales with sentiment strength times evidence quality', () => {
      const result = computeSignalScore({ sentimentScore: 0.5, relevance: 0.7, sourceTrust: 0.7, novelty: 0.6, velocity: 0.6 })
      expect(result.confidence).toBeCloseTo(0.33, 2)
    })
  })

  describe('explanation string', () => {
    it('contains sentiment direction and percentages for all components', () => {
      const result = computeSignalScore({ sentimentScore: 0.5, relevance: 0.7, sourceTrust: 0.7, novelty: 0.6, velocity: 0.6 })
      expect(result.explanation).toContain('Sentiment positive')
      expect(result.explanation).toContain('75%')
      expect(result.explanation).toContain('Relevance 70%')
      expect(result.explanation).toContain('Source trust 70%')
      expect(result.explanation).toContain('Novelty 60%')
      expect(result.explanation).toContain('Velocity 60%')
      expect(result.explanation).toContain('Evidence quality')
    })

    it('uses "negative" direction when sentimentScore is below -0.1', () => {
      expect(computeSignalScore(strongEvidence(-0.5)).explanation).toContain('Sentiment negative')
    })

    it('uses "neutral" direction when sentimentScore is between -0.1 and 0.1', () => {
      expect(computeSignalScore(strongEvidence(0.05)).explanation).toContain('Sentiment neutral')
    })
  })

  describe('components object', () => {
    it('returns sentiment normalised to [0,1] and the other inputs unchanged', () => {
      const result = computeSignalScore({ sentimentScore: 1.0, relevance: 0.8, sourceTrust: 0.7, novelty: 0.6, velocity: 0.5 })
      expect(result.components.sentiment).toBeCloseTo(1.0)
      expect(result.components.relevance).toBeCloseTo(0.8)
      expect(result.components.sourceTrust).toBeCloseTo(0.7)
      expect(result.components.novelty).toBeCloseTo(0.6)
      expect(result.components.velocity).toBeCloseTo(0.5)
    })

    it('normalises sentimentScore=-1 to a sentiment component of 0', () => {
      expect(computeSignalScore(strongEvidence(-1)).components.sentiment).toBeCloseTo(0.0)
    })
  })
})

// ── getSourceTrust ────────────────────────────────────────────────────────────

describe('getSourceTrust', () => {
  it('returns 0.92 for Reuters', () => {
    expect(getSourceTrust('Reuters')).toBeCloseTo(0.92)
  })

  it('returns 0.91 for Bloomberg', () => {
    expect(getSourceTrust('Bloomberg')).toBeCloseTo(0.91)
  })

  it('returns 0.90 for Financial Times', () => {
    expect(getSourceTrust('Financial Times')).toBeCloseTo(0.90)
  })

  it('returns 0.90 for Wall Street Journal', () => {
    expect(getSourceTrust('Wall Street Journal')).toBeCloseTo(0.90)
  })

  it('returns 0.85 for CNBC', () => {
    expect(getSourceTrust('CNBC')).toBeCloseTo(0.85)
  })

  it('returns 0.72 for Seeking Alpha', () => {
    expect(getSourceTrust('Seeking Alpha')).toBeCloseTo(0.72)
  })

  it('returns default trust of 0.70 for unknown sources', () => {
    expect(getSourceTrust('SomeRandomBlog')).toBeCloseTo(0.70)
    expect(getSourceTrust('')).toBeCloseTo(0.70)
    expect(getSourceTrust('Unknown Source')).toBeCloseTo(0.70)
  })

  it('returns a value between 0 and 1 for all built-in sources', () => {
    const sources = [
      'Reuters', 'Bloomberg', 'Financial Times', 'Wall Street Journal',
      'Associated Press', 'CNBC', 'MarketWatch', 'Finnhub', 'Seeking Alpha',
    ]
    for (const source of sources) {
      const trust = getSourceTrust(source)
      expect(trust).toBeGreaterThan(0)
      expect(trust).toBeLessThanOrEqual(1)
    }
  })
})
