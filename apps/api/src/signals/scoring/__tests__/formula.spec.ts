/// <reference types="jest" />
import { computeSignalScore, getSourceTrust, ScoringInputs } from '../formula'

// ── helpers ──────────────────────────────────────────────────────────────────

function allHigh(): ScoringInputs {
  return { sentimentScore: 1.0, relevance: 1.0, sourceTrust: 1.0, novelty: 1.0, velocity: 1.0 }
}

function allLow(): ScoringInputs {
  return { sentimentScore: -1.0, relevance: 0.0, sourceTrust: 0.0, novelty: 0.0, velocity: 0.0 }
}

// ── computeSignalScore ────────────────────────────────────────────────────────

describe('computeSignalScore', () => {
  describe('label thresholds', () => {
    it('returns STRONG_BUY when all inputs are at maximum', () => {
      const result = computeSignalScore(allHigh())

      expect(result.score).toBe(100)
      expect(result.label).toBe('STRONG_BUY')
    })

    it('returns STRONG_SELL when all inputs are at minimum', () => {
      const result = computeSignalScore(allLow())

      expect(result.score).toBe(0)
      expect(result.label).toBe('STRONG_SELL')
    })

    it('returns BUY for inputs producing score in [65, 79]', () => {
      // s=0.75, weighted = 0.75*0.35 + 0.7*0.20 + 0.7*0.20 + 0.6*0.15 + 0.6*0.10 = 0.6925 → score=69
      const result = computeSignalScore({
        sentimentScore: 0.5,
        relevance: 0.7,
        sourceTrust: 0.7,
        novelty: 0.6,
        velocity: 0.6,
      })

      expect(result.score).toBe(69)
      expect(result.label).toBe('BUY')
    })

    it('returns WATCH for inputs producing score in [45, 64]', () => {
      // s=0.5, all others=0.5 → weighted=0.5 → score=50
      const result = computeSignalScore({
        sentimentScore: 0.0,
        relevance: 0.5,
        sourceTrust: 0.5,
        novelty: 0.5,
        velocity: 0.5,
      })

      expect(result.score).toBe(50)
      expect(result.label).toBe('WATCH')
    })

    it('returns SELL for inputs producing score in [35, 44]', () => {
      // s=0.4, weighted = 0.4*0.35 + 0.3*0.20 + 0.4*0.20 + 0.3*0.15 + 0.3*0.10 = 0.355 → score=36
      const result = computeSignalScore({
        sentimentScore: -0.2,
        relevance: 0.3,
        sourceTrust: 0.4,
        novelty: 0.3,
        velocity: 0.3,
      })

      expect(result.score).toBe(36)
      expect(result.label).toBe('SELL')
    })

    it('returns STRONG_SELL for score below 35', () => {
      // s=0.2, all others=0.1 → weighted = 0.2*0.35 + 0.1*0.65 = 0.07+0.065 = 0.135 → score=14
      const result = computeSignalScore({
        sentimentScore: -0.6,
        relevance: 0.1,
        sourceTrust: 0.1,
        novelty: 0.1,
        velocity: 0.1,
      })

      expect(result.score).toBeLessThan(35)
      expect(result.label).toBe('STRONG_SELL')
    })
  })

  describe('score boundaries', () => {
    it('score is exactly 100 when all inputs are 1.0', () => {
      expect(computeSignalScore(allHigh()).score).toBe(100)
    })

    it('score is exactly 0 when sentimentScore=-1 and all other inputs are 0', () => {
      expect(computeSignalScore(allLow()).score).toBe(0)
    })

    it('score is always in the range [0, 100] for extreme inputs', () => {
      const cases: ScoringInputs[] = [
        allHigh(),
        allLow(),
        { sentimentScore: 0.0, relevance: 0.5, sourceTrust: 0.5, novelty: 0.5, velocity: 0.5 },
        { sentimentScore: -1.0, relevance: 1.0, sourceTrust: 1.0, novelty: 1.0, velocity: 1.0 },
      ]
      for (const inputs of cases) {
        const { score } = computeSignalScore(inputs)
        expect(score).toBeGreaterThanOrEqual(0)
        expect(score).toBeLessThanOrEqual(100)
      }
    })
  })

  describe('confidence calculation', () => {
    it('returns confidence 1.0 when all factors agree on positive direction', () => {
      const result = computeSignalScore(allHigh())

      expect(result.confidence).toBe(1.0)
    })

    it('returns confidence 1.0 when all factors agree on negative direction', () => {
      const result = computeSignalScore(allLow())

      expect(result.confidence).toBe(1.0)
    })

    it('returns partial confidence when signals are mixed', () => {
      // positive direction (s=0.75 > 0.5), but relevance and novelty below 0.5
      const result = computeSignalScore({
        sentimentScore: 0.5,  // s=0.75 → positive
        relevance: 0.3,       // disagrees
        sourceTrust: 0.7,     // agrees
        novelty: 0.3,         // disagrees
        velocity: 0.7,        // agrees
      })

      // factors agreeing (> 0.5): s=0.75, sourceTrust=0.7, velocity=0.7 → 3 of 5
      expect(result.confidence).toBeCloseTo(0.6, 5)
    })
  })

  describe('explanation string', () => {
    it('contains sentiment direction, percentages for all five components', () => {
      // sentimentScore=0.5 → s=0.75 → direction='positive'
      const result = computeSignalScore({
        sentimentScore: 0.5,
        relevance: 0.7,
        sourceTrust: 0.7,
        novelty: 0.6,
        velocity: 0.6,
      })

      expect(result.explanation).toContain('Sentiment positive')
      expect(result.explanation).toContain('75%')    // s * 100 = 75
      expect(result.explanation).toContain('Relevance 70%')
      expect(result.explanation).toContain('Source trust 70%')
      expect(result.explanation).toContain('Novelty 60%')
      expect(result.explanation).toContain('Velocity 60%')
    })

    it('uses "negative" direction when sentimentScore is below -0.1', () => {
      const result = computeSignalScore({ ...allLow(), sentimentScore: -0.5 })

      expect(result.explanation).toContain('Sentiment negative')
    })

    it('uses "neutral" direction when sentimentScore is between -0.1 and 0.1', () => {
      const result = computeSignalScore({
        sentimentScore: 0.05,
        relevance: 0.5,
        sourceTrust: 0.5,
        novelty: 0.5,
        velocity: 0.5,
      })

      expect(result.explanation).toContain('Sentiment neutral')
    })
  })

  describe('components object', () => {
    it('returns correct sentiment component as normalised [0,1] value', () => {
      const result = computeSignalScore({
        sentimentScore: 1.0,
        relevance: 0.8,
        sourceTrust: 0.7,
        novelty: 0.6,
        velocity: 0.5,
      })

      // s = (1.0 + 1) / 2 = 1.0
      expect(result.components.sentiment).toBeCloseTo(1.0)
      expect(result.components.relevance).toBeCloseTo(0.8)
      expect(result.components.sourceTrust).toBeCloseTo(0.7)
      expect(result.components.novelty).toBeCloseTo(0.6)
      expect(result.components.velocity).toBeCloseTo(0.5)
    })

    it('normalises sentimentScore=-1 to sentiment component of 0', () => {
      const result = computeSignalScore(allLow())

      expect(result.components.sentiment).toBeCloseTo(0.0)
    })
  })

  describe('weighted formula accuracy', () => {
    it('matches hand-calculated score for known inputs', () => {
      // s = (0.6 + 1) / 2 = 0.8
      // weighted = 0.8*0.35 + 0.6*0.20 + 0.7*0.20 + 0.5*0.15 + 0.4*0.10
      //          = 0.28 + 0.12 + 0.14 + 0.075 + 0.04 = 0.655
      // score = Math.round(0.655 * 100) = 66
      const result = computeSignalScore({
        sentimentScore: 0.6,
        relevance: 0.6,
        sourceTrust: 0.7,
        novelty: 0.5,
        velocity: 0.4,
      })

      expect(result.score).toBe(66)
      expect(result.label).toBe('BUY')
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
