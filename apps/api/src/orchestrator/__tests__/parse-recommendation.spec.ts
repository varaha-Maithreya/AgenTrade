import { parseRecommendation } from '../orchestrator.service'

describe('parseRecommendation', () => {
  it('prefers the explicit final proposal line', () => {
    const text = 'Buyers are cautious and some may sell into strength.\nFINAL TRANSACTION PROPOSAL: **HOLD**'
    expect(parseRecommendation(text)).toBe('HOLD')
  })

  it('uses the last proposal when several are present', () => {
    const text = 'FINAL TRANSACTION PROPOSAL: **BUY**\n...revised...\nFINAL TRANSACTION PROPOSAL: **SELL**'
    expect(parseRecommendation(text)).toBe('SELL')
  })

  it('reads a labelled verdict when no proposal line exists', () => {
    expect(parseRecommendation('Final verdict: SELL. Confidence: HIGH')).toBe('SELL')
  })

  it('does not match substrings such as "buyback" or "seller"', () => {
    expect(parseRecommendation('The buyback program and seller exhaustion matter.')).toBe('HOLD')
  })

  it('falls back to HOLD on ties and N/A on empty text', () => {
    expect(parseRecommendation('Could be a BUY, could be a SELL.')).toBe('HOLD')
    expect(parseRecommendation('')).toBe('N/A')
  })
})
